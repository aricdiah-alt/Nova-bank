-- Nova Bank Phase 20: Support email inbox (Resend receiving and replies)
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
create table if not exists public.support_emails (
  id uuid primary key default gen_random_uuid(),
  resend_email_id text not null unique,
  message_id text,
  from_name text,
  from_email text not null,
  to_email text not null default 'support@novaapaybanking.com',
  subject text not null default '(no subject)',
  text_body text,
  html_body text,
  status text not null default 'unread'
    check (status in ('unread','read','replied','closed')),
  received_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists support_emails_received_idx
  on public.support_emails (received_at desc);
create index if not exists support_emails_status_idx
  on public.support_emails (status, received_at desc);
create table if not exists public.support_replies (
  id uuid primary key default gen_random_uuid(),
  support_email_id uuid not null
    references public.support_emails (id) on delete cascade,
  body text not null,
  sent_by uuid references public.profiles (id) on delete set null,
  resend_id text,
  created_at timestamptz not null default now()
);
create index if not exists support_replies_email_idx
  on public.support_replies (support_email_id, created_at);
create table if not exists public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  support_email_id uuid not null
    references public.support_emails (id) on delete cascade,
  filename text,
  content_type text,
  storage_path text,
  download_url text,
  created_at timestamptz not null default now()
);
create index if not exists support_attachments_email_idx
  on public.support_attachments (support_email_id);
alter table public.support_emails enable row level security;
alter table public.support_replies enable row level security;
alter table public.support_attachments enable row level security;
grant select, insert, update, delete on public.support_emails to authenticated;
grant select, insert, update, delete on public.support_replies to authenticated;
grant select, insert, update, delete on public.support_attachments to authenticated;
grant select, insert, update, delete on public.support_emails to service_role;
grant select, insert, update, delete on public.support_replies to service_role;
grant select, insert, update, delete on public.support_attachments to service_role;
drop policy if exists "support_emails: admin all" on public.support_emails;
create policy "support_emails: admin all" on public.support_emails
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
drop policy if exists "support_replies: admin all" on public.support_replies;
create policy "support_replies: admin all" on public.support_replies
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
drop policy if exists "support_attachments: admin all" on public.support_attachments;
create policy "support_attachments: admin all" on public.support_attachments
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
