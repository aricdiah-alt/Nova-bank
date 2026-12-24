-- ============================================================================
-- Nova Bank Phase 19: Email system logs and marketing preference
-- Run once in the Nova Bank Supabase project SQL Editor.
-- Safe to re-run. No DO blocks.
-- Sections are short so the file can be split into small parts if needed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Section 1: Email logs
-- ----------------------------------------------------------------------------
create table if not exists public.email_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  recipient text not null,
  template text not null,
  subject text not null,
  status text not null default 'sent'
    check (status in ('sent', 'failed', 'not_configured')),
  provider_id text,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists email_logs_created_idx
  on public.email_logs (created_at desc);
create index if not exists email_logs_user_idx
  on public.email_logs (user_id);

alter table public.email_logs enable row level security;

grant select, insert on public.email_logs to authenticated;

drop policy if exists "email_logs: admin read" on public.email_logs;
create policy "email_logs: admin read" on public.email_logs
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "email_logs: insert own or admin" on public.email_logs;
create policy "email_logs: insert own or admin" on public.email_logs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    or public.has_role(auth.uid(), 'admin')
  );

-- ----------------------------------------------------------------------------
-- Section 2: Marketing email preference
-- Broadcasts skip customers with marketing_opt_out = true.
-- Transactional emails (deposits, transfers, decisions) always send.
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists marketing_opt_out boolean not null default false;
