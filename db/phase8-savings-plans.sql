-- ============================================================================
-- Nova Bank Phase 8: Admin-managed DPS and FDR products for "Our Plans"
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- This is the public product catalogue behind the DPS and FDR tabs of the
-- "Our Plans" section. It is separate from dps_plans and fdr_deposits, which
-- hold each customer's own subscriptions. Loan plans stay in loan_plans
-- (Phase 7) and are reused by the Loan tab, so nothing is duplicated.
-- interest_rate is a percentage: 6 means 6%. Rates, amounts and durations
-- are read from this table on every page load, never hardcoded.
-- ============================================================================

create table if not exists public.savings_plans (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('dps', 'fdr')),
  name text not null,
  description text,
  amount numeric(14, 2) not null check (amount > 0),
  currency text not null default 'USD',
  interest_rate numeric(8, 4) not null check (interest_rate >= 0),
  duration_days int not null check (duration_days > 0),
  installments int check (installments is null or installments > 0),
  installment_frequency text,
  installment_slice numeric(14, 2)
    check (installment_slice is null or installment_slice > 0),
  min_amount numeric(14, 2) check (min_amount is null or min_amount >= 0),
  max_amount numeric(14, 2) check (max_amount is null or max_amount > 0),
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    max_amount is null or min_amount is null or max_amount >= min_amount
  )
);

create index if not exists savings_plans_active_sort_idx
  on public.savings_plans (category, is_active, sort_order, name);

alter table public.savings_plans enable row level security;

-- Public Our Plans section: anyone, signed in or not, may read ACTIVE
-- plans only. Inactive plans never show to website visitors.
drop policy if exists "savings_plans: public read active"
  on public.savings_plans;
create policy "savings_plans: public read active" on public.savings_plans
  for select to anon, authenticated
  using (is_active = true);

-- Admins see every plan (active and inactive) and manage them. Only the
-- admin role can create, edit, activate, deactivate or delete DPS and FDR
-- products, so only admins can change the rates the website displays.
drop policy if exists "savings_plans: admin manages" on public.savings_plans;
create policy "savings_plans: admin manages" on public.savings_plans
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.savings_plans to anon, authenticated;
grant insert, update, delete on public.savings_plans to authenticated;

-- Seed default plans only when the table is empty, so re-running this file
-- never duplicates plans, resurrects deleted plans, or overwrites admin
-- edits. DPS amount is the per-installment amount; FDR amount is the
-- deposit amount.
insert into public.savings_plans
  (category, name, description, amount, currency, interest_rate,
   duration_days, installments, installment_frequency, installment_slice,
   min_amount, max_amount, is_active, sort_order)
select seed.category, seed.name, seed.description, seed.amount,
       seed.currency, seed.interest_rate, seed.duration_days,
       seed.installments, seed.installment_frequency,
       seed.installment_slice, seed.min_amount, seed.max_amount,
       seed.is_active, seed.sort_order
from (values
  ('dps', 'Starter Saver',
   'Start small and build the savings habit, one installment at a time.',
   50::numeric, 'USD', 6::numeric, 30, 12, 'Monthly', 50::numeric,
   50::numeric, null::numeric, true, 1),
  ('dps', 'Growth Saver',
   'A bigger monthly step for goals that are getting closer.',
   100::numeric, 'USD', 8::numeric, 90, 12, 'Monthly', 100::numeric,
   100::numeric, null::numeric, true, 2),
  ('dps', 'Premium Saver',
   'Our highest DPS rate for committed savers.',
   250::numeric, 'USD', 10::numeric, 180, 12, 'Monthly', 250::numeric,
   250::numeric, null::numeric, true, 3),
  ('fdr', 'Fixed Starter',
   'Lock in a lump sum for a short term and earn a fixed return.',
   500::numeric, 'USD', 6::numeric, 90, null::int, null::text,
   null::numeric, 500::numeric, null::numeric, true, 1),
  ('fdr', 'Fixed Plus',
   'A longer lock-in with a higher fixed rate.',
   1000::numeric, 'USD', 8::numeric, 180, null::int, null::text,
   null::numeric, 1000::numeric, null::numeric, true, 2),
  ('fdr', 'Fixed Premium',
   'Our highest fixed deposit rate for a full year.',
   5000::numeric, 'USD', 12::numeric, 365, null::int, null::text,
   null::numeric, 5000::numeric, null::numeric, true, 3)
) as seed(category, name, description, amount, currency, interest_rate,
          duration_days, installments, installment_frequency,
          installment_slice, min_amount, max_amount, is_active, sort_order)
where not exists (select 1 from public.savings_plans);
