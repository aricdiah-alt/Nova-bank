-- ============================================================================
-- Nova Bank Phase 6: Pay, Grow, Earn, Account
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Profile columns for referral, phone, preferences and transaction PIN.
-- ----------------------------------------------------------------------------
alter table public.profiles add column if not exists referral_code text;
alter table public.profiles add column if not exists referred_by text;
alter table public.profiles add column if not exists phone text;
alter table public.profiles add column if not exists preferences jsonb not null default '{}'::jsonb;
alter table public.profiles add column if not exists transaction_pin_hash text;

create unique index if not exists profiles_referral_code_idx
  on public.profiles (referral_code) where referral_code is not null;
create index if not exists profiles_referred_by_idx
  on public.profiles (referred_by) where referred_by is not null;

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------
create table if not exists public.payment_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  slug text not null unique,
  account_id uuid references public.accounts (id) on delete set null,
  account_number text not null,
  payee_name text not null,
  amount numeric(14, 2) check (amount is null or amount > 0),
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.dps_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  monthly_amount numeric(14, 2) not null check (monthly_amount > 0),
  tenure_months int not null check (tenure_months between 1 and 60),
  interest_rate numeric(6, 4) not null default 0.08 check (interest_rate >= 0),
  installments_paid int not null default 0 check (installments_paid >= 0),
  accumulated numeric(14, 2) not null default 0 check (accumulated >= 0),
  status text not null default 'active'
    check (status in ('active', 'completed', 'cancelled')),
  next_due_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.fdr_deposits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  principal numeric(14, 2) not null check (principal > 0),
  interest_rate numeric(6, 4) not null default 0 check (interest_rate >= 0),
  term_months int not null check (term_months between 1 and 60),
  maturity_date date not null,
  maturity_value numeric(14, 2) not null check (maturity_value >= 0),
  status text not null default 'active' check (status in ('active', 'closed')),
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.rewards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  points int not null check (points <> 0),
  reason text not null,
  reference text,
  created_at timestamptz not null default now()
);

create table if not exists public.business_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete cascade,
  business_name text not null,
  business_type text not null,
  registration_number text,
  monthly_volume text,
  status text not null default 'active' check (status in ('active', 'pending')),
  account_id uuid references public.accounts (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  subject text not null,
  category text not null,
  message text not null,
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'resolved', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.id_verifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  id_type text not null,
  id_number text not null,
  legal_name text not null,
  date_of_birth date not null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists payment_links_user_idx on public.payment_links (user_id);
create index if not exists payment_links_slug_idx on public.payment_links (slug);
create index if not exists dps_plans_user_idx on public.dps_plans (user_id);
create index if not exists fdr_deposits_user_idx on public.fdr_deposits (user_id);
create index if not exists rewards_user_created_idx
  on public.rewards (user_id, created_at desc);
create index if not exists support_tickets_user_idx
  on public.support_tickets (user_id, created_at desc);
create index if not exists id_verifications_user_idx
  on public.id_verifications (user_id, created_at desc);

-- ----------------------------------------------------------------------------
-- Row level security
-- ----------------------------------------------------------------------------
alter table public.payment_links enable row level security;
alter table public.dps_plans enable row level security;
alter table public.fdr_deposits enable row level security;
alter table public.rewards enable row level security;
alter table public.business_accounts enable row level security;
alter table public.support_tickets enable row level security;
alter table public.id_verifications enable row level security;

-- Payment links: owners manage their own. Anyone (even signed out) may read
-- ACTIVE links only, so the public /pay/<slug> page can show payee, amount
-- and description. Note: RLS cannot hide individual columns, so an active
-- link row exposes its account number and owner id to anyone who queries it.
-- Slugs are random and the account number is the intended payee detail.
drop policy if exists "payment_links: manage own" on public.payment_links;
create policy "payment_links: manage own" on public.payment_links
  for all to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'))
  with check (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "payment_links: public read active" on public.payment_links;
create policy "payment_links: public read active" on public.payment_links
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "dps_plans: manage own" on public.dps_plans;
create policy "dps_plans: manage own" on public.dps_plans
  for all to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'))
  with check (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "fdr_deposits: manage own" on public.fdr_deposits;
create policy "fdr_deposits: manage own" on public.fdr_deposits
  for all to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'))
  with check (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- Rewards: users read their own ledger only. Points are written by database
-- triggers and the redeem_rewards function, never directly by the browser.
drop policy if exists "rewards: read own or admin" on public.rewards;
create policy "rewards: read own or admin" on public.rewards
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "business_accounts: manage own" on public.business_accounts;
create policy "business_accounts: manage own" on public.business_accounts
  for all to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'))
  with check (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "support_tickets: read own or admin" on public.support_tickets;
create policy "support_tickets: read own or admin" on public.support_tickets
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "support_tickets: create own" on public.support_tickets;
create policy "support_tickets: create own" on public.support_tickets
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "support_tickets: admin manages" on public.support_tickets;
create policy "support_tickets: admin manages" on public.support_tickets
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

drop policy if exists "id_verifications: read own or admin" on public.id_verifications;
create policy "id_verifications: read own or admin" on public.id_verifications
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "id_verifications: create own" on public.id_verifications;
create policy "id_verifications: create own" on public.id_verifications
  for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists "id_verifications: admin manages" on public.id_verifications;
create policy "id_verifications: admin manages" on public.id_verifications
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- ----------------------------------------------------------------------------
-- Grants. RLS above restricts rows; these let the roles reach the tables.
-- The only anonymous access in the whole app is reading active payment links.
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on public.payment_links to authenticated;
grant select on public.payment_links to anon;
grant select, insert, update, delete on public.dps_plans to authenticated;
grant select, insert, update, delete on public.fdr_deposits to authenticated;
grant select on public.rewards to authenticated;
grant select, insert, update, delete on public.business_accounts to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
grant select, insert, update on public.id_verifications to authenticated;

-- ----------------------------------------------------------------------------
-- Rewards: 1 point per $10 on eligible deposits and outgoing transfers,
-- capped at 100 points per transaction and 200 points per day from this
-- rule, so deposit/withdraw loops cannot farm unlimited points.
-- Internal movements (DPS, FDR, welcome bonus, reward redemption, admin
-- adjustments) earn nothing.
-- ----------------------------------------------------------------------------
create or replace function public.award_transaction_points()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  pts int;
  today_pts int;
begin
  if new.type not in ('deposit', 'transfer_out') then
    return new;
  end if;
  if coalesce(new.description, '') ilike 'Reward%'
     or coalesce(new.description, '') ilike 'Welcome bonus%'
     or coalesce(new.description, '') ilike 'DPS%'
     or coalesce(new.description, '') ilike 'FDR%'
     or coalesce(new.description, '') ilike 'Admin adjustment%' then
    return new;
  end if;
  pts := least(100, floor(abs(new.amount) / 10)::int);
  if pts <= 0 then
    return new;
  end if;
  select coalesce(sum(points), 0) into today_pts
  from public.rewards
  where user_id = new.user_id
    and reason = 'Transaction reward'
    and created_at >= date_trunc('day', now());
  pts := least(pts, greatest(0, 200 - today_pts));
  if pts <= 0 then
    return new;
  end if;
  insert into public.rewards (user_id, points, reason, reference)
  values (new.user_id, pts, 'Transaction reward', new.reference);
  return new;
end;
$$;

drop trigger if exists on_transaction_award_points on public.transactions;
create trigger on_transaction_award_points
  after insert on public.transactions
  for each row execute function public.award_transaction_points();

-- ----------------------------------------------------------------------------
-- Referral bonus: when a profile gains a referred_by code, award 500 points
-- to the referrer and 100 points to the new user, once per referred user.
-- ----------------------------------------------------------------------------
create or replace function public.award_referral_bonus()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  referrer_id uuid;
begin
  if new.referred_by is null or trim(new.referred_by) = '' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.referred_by is not null then
    return new;
  end if;
  select id into referrer_id
  from public.profiles
  where referral_code = trim(new.referred_by)
  limit 1;
  if referrer_id is null or referrer_id = new.id then
    return new;
  end if;
  if exists (
    select 1 from public.rewards
    where reference = 'referral:' || new.id::text
  ) then
    return new;
  end if;
  insert into public.rewards (user_id, points, reason, reference)
  values (referrer_id, 500, 'Referral bonus: friend joined',
          'referral:' || new.id::text);
  insert into public.rewards (user_id, points, reason, reference)
  values (new.id, 100, 'Referral welcome bonus',
          'referral:' || new.id::text);
  insert into public.notifications (user_id, title, body)
  values (referrer_id, 'Referral bonus earned',
          'A friend joined Nova Bank with your code. You earned 500 reward points.');
  return new;
end;
$$;

drop trigger if exists on_profile_referral_bonus on public.profiles;
create trigger on_profile_referral_bonus
  after insert or update of referred_by on public.profiles
  for each row execute function public.award_referral_bonus();

-- ----------------------------------------------------------------------------
-- Redeem rewards: 100 points = $1, credited to the chosen account.
-- ----------------------------------------------------------------------------
create or replace function public.redeem_rewards(
  p_points int,
  p_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts%rowtype;
  balance_pts int;
  amount_usd numeric;
  ref text := gen_random_uuid()::text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_points is null or p_points < 100 or p_points % 100 <> 0 then
    raise exception 'Redeem at least 100 points, in multiples of 100.';
  end if;
  select * into acct
  from public.accounts
  where id = p_account_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Account not found.';
  end if;
  if acct.status <> 'active' then
    raise exception 'Account is %.', acct.status;
  end if;
  select coalesce(sum(points), 0) into balance_pts
  from public.rewards
  where user_id = auth.uid();
  if balance_pts < p_points then
    raise exception 'Insufficient reward points.';
  end if;
  amount_usd := p_points / 100.0;
  insert into public.rewards (user_id, points, reason, reference)
  values (auth.uid(), -p_points, 'Reward redemption', ref);
  update public.accounts
  set balance = balance + amount_usd, updated_at = now()
  where id = acct.id
  returning * into acct;
  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description, reference)
  values
    (acct.id, auth.uid(), 'deposit', amount_usd, acct.balance,
     'Reward redemption', ref);
  insert into public.notifications (user_id, title, body)
  values (auth.uid(), 'Rewards redeemed',
          'You redeemed ' || p_points || ' points for $' ||
          to_char(amount_usd, 'FM999999990.00') || '.');
  return jsonb_build_object(
    'reference', ref,
    'points_redeemed', p_points,
    'amount', amount_usd,
    'new_balance', acct.balance,
    'points_balance', balance_pts - p_points);
end;
$$;

revoke execute on function public.redeem_rewards(int, uuid) from public, anon;
grant execute on function public.redeem_rewards(int, uuid) to authenticated;
revoke execute on function public.award_transaction_points() from public, anon, authenticated;
revoke execute on function public.award_referral_bonus() from public, anon, authenticated;
