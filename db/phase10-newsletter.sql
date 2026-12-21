-- ============================================================================
-- Nova Bank Phase 10: Newsletter subscribers from the website footer
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- Visitors can subscribe with an email address from the footer. Email
-- addresses are private: the public can only INSERT, never read the list.
-- Only admins can view or remove subscribers in the Admin Dashboard.
-- ============================================================================

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists newsletter_subscribers_created_idx
  on public.newsletter_subscribers (created_at desc);

alter table public.newsletter_subscribers enable row level security;

-- Footer signup: anyone, signed in or not, may subscribe an email
-- address. There is deliberately no public select policy, so the
-- subscriber list can never be read from the website.
drop policy if exists "newsletter: public subscribe"
  on public.newsletter_subscribers;
create policy "newsletter: public subscribe"
  on public.newsletter_subscribers
  for insert to anon, authenticated
  with check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$');

-- Admins see and manage the subscriber list.
drop policy if exists "newsletter: admin manages"
  on public.newsletter_subscribers;
create policy "newsletter: admin manages"
  on public.newsletter_subscribers
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant insert on public.newsletter_subscribers to anon, authenticated;
grant select, update, delete on public.newsletter_subscribers
  to authenticated;
