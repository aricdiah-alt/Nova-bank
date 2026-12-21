-- ============================================================================
-- Nova Bank Phase 7: Admin-managed loan plans for the public loan calculator
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- The interest percentage for the public Bank Loan Calculator lives here, in
-- loan_plans.interest_rate, and is managed from the Admin Dashboard
-- (Admin panel, Loan plans). Nothing about rates is hardcoded in the
-- frontend: the calculator reads the selected plan's rate from this table.
-- interest_rate is a percentage: 10 means 10%.
-- ============================================================================

create table if not exists public.loan_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  interest_rate numeric(8, 4) not null check (interest_rate >= 0),
  calculation_method text not null default 'flat'
    check (calculation_method in ('flat', 'amortized')),
  duration_months int not null default 12 check (duration_months > 0),
  min_amount numeric(14, 2) not null default 100 check (min_amount >= 0),
  max_amount numeric(14, 2) not null default 50000 check (max_amount > 0),
  currency text not null default 'USD',
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_amount > min_amount)
);

create index if not exists loan_plans_active_sort_idx
  on public.loan_plans (is_active, sort_order, name);

alter table public.loan_plans enable row level security;

-- Public calculator: anyone, signed in or not, may read ACTIVE plans only.
drop policy if exists "loan_plans: public read active" on public.loan_plans;
create policy "loan_plans: public read active" on public.loan_plans
  for select to anon, authenticated
  using (is_active = true);

-- Admins see every plan (active and inactive) and manage them. Only the
-- admin role can create, edit, activate, deactivate or delete loan plans,
-- so only admins can change the interest percentage the calculator uses.
drop policy if exists "loan_plans: admin manages" on public.loan_plans;
create policy "loan_plans: admin manages" on public.loan_plans
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.loan_plans to anon, authenticated;
grant insert, update, delete on public.loan_plans to authenticated;

-- Seed default plans only when the table is empty, so re-running this file
-- never duplicates plans, resurrects deleted plans, or overwrites admin edits.
insert into public.loan_plans
  (name, description, interest_rate, calculation_method, duration_months,
   min_amount, max_amount, currency, is_active, sort_order)
select seed.name, seed.description, seed.interest_rate,
       seed.calculation_method, seed.duration_months, seed.min_amount,
       seed.max_amount, seed.currency, seed.is_active, seed.sort_order
from (values
  ('Personal Loan', 'Everyday borrowing for personal needs.',
   10::numeric, 'flat', 12, 100::numeric, 10000::numeric, 'USD', true, 1),
  ('Business Loan', 'Working capital and growth funding for your business.',
   12::numeric, 'flat', 24, 1000::numeric, 50000::numeric, 'USD', true, 2),
  ('Quick Loan', 'A smaller, shorter loan for quick needs.',
   15::numeric, 'flat', 6, 50::numeric, 2000::numeric, 'USD', true, 3)
) as seed(name, description, interest_rate, calculation_method,
          duration_months, min_amount, max_amount, currency, is_active,
          sort_order)
where not exists (select 1 from public.loan_plans);
