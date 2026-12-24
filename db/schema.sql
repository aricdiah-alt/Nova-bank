-- ============================================================================
-- Nova Bank — database setup
-- A fully SIMULATED USD demo bank. No real money is held or moved.
--
-- HOW TO USE
--   1. Create a brand-new Supabase project (keep it separate from other apps).
--   2. Open SQL Editor -> New query, paste this whole file, and Run.
--   3. Copy the project URL + publishable/anon key into .env (see README).
--   Never put the secret / service-role key in frontend code or .env.
--
-- The script is safe to re-run: objects are created if missing and policies
-- are dropped/recreated. It never grants anonymous access to banking data.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- Enums
-- ----------------------------------------------------------------------------
do $$ begin create type public.app_role as enum ('admin', 'customer');
exception when duplicate_object then null; end $$;

do $$ begin create type public.account_type as enum ('checking', 'savings');
exception when duplicate_object then null; end $$;

do $$ begin create type public.account_status as enum ('active', 'frozen', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin create type public.transaction_type as enum (
  'deposit', 'withdrawal', 'transfer_in', 'transfer_out',
  'loan_disbursement', 'loan_repayment', 'interest', 'fee'
);
exception when duplicate_object then null; end $$;

do $$ begin create type public.card_type as enum ('virtual', 'physical');
exception when duplicate_object then null; end $$;

do $$ begin create type public.card_status as enum ('active', 'frozen', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin create type public.loan_status as enum (
  'pending', 'approved', 'rejected', 'active', 'paid_off', 'defaulted'
);
exception when duplicate_object then null; end $$;

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_number text not null unique,
  account_type public.account_type not null,
  currency text not null default 'USD' check (currency = 'USD'),
  balance numeric(14, 2) not null default 0 check (balance >= 0),
  interest_rate numeric(6, 4) not null default 0 check (interest_rate >= 0),
  status public.account_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type public.transaction_type not null,
  -- Signed: positive = money in, negative = money out.
  amount numeric(14, 2) not null check (amount <> 0),
  balance_after numeric(14, 2) not null check (balance_after >= 0),
  description text,
  counterparty_account_number text,
  reference text not null default gen_random_uuid()::text,
  created_at timestamptz not null default now()
);

create table if not exists public.beneficiaries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nickname text not null,
  account_number text not null,
  created_at timestamptz not null default now(),
  unique (user_id, account_number)
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  card_type public.card_type not null default 'virtual',
  -- Demo card number only; never store real card numbers like this.
  card_number text not null,
  expiry_month int not null check (expiry_month between 1 and 12),
  expiry_year int not null,
  cvv text not null,
  status public.card_status not null default 'active',
  spending_limit numeric(14, 2) not null default 5000 check (spending_limit >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  account_id uuid not null references public.accounts (id) on delete cascade,
  principal numeric(14, 2) not null check (principal > 0),
  interest_rate numeric(6, 4) not null default 0.0899 check (interest_rate >= 0),
  term_months int not null check (term_months between 1 and 60),
  monthly_payment numeric(14, 2) not null check (monthly_payment > 0),
  outstanding_balance numeric(14, 2) not null check (outstanding_balance >= 0),
  purpose text,
  status public.loan_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loan_payments (
  id uuid primary key default gen_random_uuid(),
  loan_id uuid not null references public.loans (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  amount numeric(14, 2) not null check (amount > 0),
  due_date date,
  paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists accounts_user_id_idx on public.accounts (user_id);
create index if not exists transactions_user_created_idx
  on public.transactions (user_id, created_at desc);
create index if not exists transactions_account_created_idx
  on public.transactions (account_id, created_at desc);
create index if not exists beneficiaries_user_id_idx on public.beneficiaries (user_id);
create index if not exists cards_user_id_idx on public.cards (user_id);
create index if not exists loans_user_id_idx on public.loans (user_id);
create index if not exists loan_payments_loan_id_idx on public.loan_payments (loan_id);
create index if not exists notifications_user_unread_idx
  on public.notifications (user_id, is_read, created_at desc);
create index if not exists user_roles_user_id_idx on public.user_roles (user_id);

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------

-- Admin check, enforced in the database. Security definer so RLS policies can
-- use it without recursive policy lookups on user_roles.
create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.user_roles
    where user_id = _user_id and role = _role
  );
$$;

-- Unique 10-digit demo account number.
create or replace function public.generate_account_number()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
begin
  loop
    candidate := lpad((floor(random() * 9000000000) + 1000000000)::bigint::text, 10, '0');
    exit when not exists (
      select 1 from public.accounts where account_number = candidate
    );
  end loop;
  return candidate;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists accounts_touch on public.accounts;
create trigger accounts_touch before update on public.accounts
  for each row execute function public.touch_updated_at();

drop trigger if exists cards_touch on public.cards;
create trigger cards_touch before update on public.cards
  for each row execute function public.touch_updated_at();

drop trigger if exists loans_touch on public.loans;
create trigger loans_touch before update on public.loans
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- New-user setup: profile, checking with $10 welcome bonus, savings at $0,
-- virtual card, welcome notification. (Phase 5; see db/phase5-welcome-bonus.sql
-- to apply this change to an existing project.)
-- Runs as the trigger owner; the browser can never create balances directly.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  checking_id uuid;
  savings_id uuid;
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, new.raw_user_meta_data ->> 'full_name')
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'customer')
  on conflict (user_id, role) do nothing;

  insert into public.accounts
    (user_id, account_number, account_type, balance, interest_rate)
  values (new.id, public.generate_account_number(), 'checking', 10.00, 0)
  returning id into checking_id;

  insert into public.accounts
    (user_id, account_number, account_type, balance, interest_rate)
  values (new.id, public.generate_account_number(), 'savings', 0.00, 0.0410)
  returning id into savings_id;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description)
  values
    (checking_id, new.id, 'deposit', 10.00, 10.00, 'Welcome bonus');

  insert into public.cards
    (user_id, account_id, card_type, card_number, expiry_month, expiry_year, cvv)
  values (
    new.id,
    checking_id,
    'virtual',
    '4242' || lpad((floor(random() * 900000000000) + 100000000000)::bigint::text, 12, '0'),
    extract(month from now())::int,
    extract(year from now())::int + 4,
    lpad((floor(random() * 900) + 100)::int::text, 3, '0')
  );

  insert into public.notifications (user_id, title, body)
  values (
    new.id,
    'Welcome to Nova Bank 🎉',
    'Your accounts are ready. We added a $10 welcome bonus to your checking account.'
  );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Money movement. All balance changes go through these security-definer RPCs,
-- which validate ownership, status and funds, and update both sides plus the
-- transaction rows in a single database transaction (all or nothing).
-- ----------------------------------------------------------------------------
create or replace function public.transfer_funds(
  p_from_account_id uuid,
  p_to_account_number text,
  p_amount numeric,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sender public.accounts%rowtype;
  recipient public.accounts%rowtype;
  ref text := gen_random_uuid()::text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in to transfer.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Transfer amount must be greater than zero.';
  end if;
  p_amount := round(p_amount, 2);

  select * into sender
  from public.accounts
  where id = p_from_account_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Source account not found.';
  end if;
  if sender.status <> 'active' then
    raise exception 'Source account is %.', sender.status;
  end if;

  select * into recipient
  from public.accounts
  where account_number = trim(p_to_account_number)
  for update;
  if not found then
    raise exception 'No Nova Bank account found with that account number.';
  end if;
  if recipient.id = sender.id then
    raise exception 'You cannot transfer to the same account.';
  end if;
  if recipient.status <> 'active' then
    raise exception 'Recipient account is %.', recipient.status;
  end if;
  if sender.balance < p_amount then
    raise exception 'Insufficient funds.';
  end if;

  update public.accounts
  set balance = balance - p_amount
  where id = sender.id
  returning * into sender;

  update public.accounts
  set balance = balance + p_amount
  where id = recipient.id
  returning * into recipient;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description,
     counterparty_account_number, reference)
  values
    (sender.id, sender.user_id, 'transfer_out', -p_amount, sender.balance,
     coalesce(nullif(trim(p_description), ''), 'Transfer to ' || recipient.account_number),
     recipient.account_number, ref),
    (recipient.id, recipient.user_id, 'transfer_in', p_amount, recipient.balance,
     coalesce(nullif(trim(p_description), ''), 'Transfer from ' || sender.account_number),
     sender.account_number, ref);

  if recipient.user_id <> sender.user_id then
    insert into public.notifications (user_id, title, body)
    values (
      recipient.user_id,
      'Money received',
      'You received $' || to_char(p_amount, 'FM999,999,990.00') ||
      ' into your ' || recipient.account_type || ' account (simulated).'
    );
  end if;

  return jsonb_build_object(
    'reference', ref,
    'from_account_number', sender.account_number,
    'to_account_number', recipient.account_number,
    'amount', p_amount,
    'new_balance', sender.balance
  );
end;
$$;

create or replace function public.simulate_deposit(
  p_account_id uuid,
  p_amount numeric,
  p_description text default 'Simulated deposit'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then
    raise exception 'Demo deposits must be between $0.01 and $100,000.';
  end if;
  p_amount := round(p_amount, 2);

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

  update public.accounts
  set balance = balance + p_amount
  where id = acct.id
  returning * into acct;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description)
  values (acct.id, acct.user_id, 'deposit', p_amount, acct.balance,
          coalesce(nullif(trim(p_description), ''), 'Simulated deposit'));

  return jsonb_build_object('account_number', acct.account_number,
                            'new_balance', acct.balance);
end;
$$;

create or replace function public.simulate_withdrawal(
  p_account_id uuid,
  p_amount numeric,
  p_description text default 'Simulated withdrawal'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Withdrawal amount must be greater than zero.';
  end if;
  p_amount := round(p_amount, 2);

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
  if acct.balance < p_amount then
    raise exception 'Insufficient funds.';
  end if;

  update public.accounts
  set balance = balance - p_amount
  where id = acct.id
  returning * into acct;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description)
  values (acct.id, acct.user_id, 'withdrawal', -p_amount, acct.balance,
          coalesce(nullif(trim(p_description), ''), 'Simulated withdrawal'));

  return jsonb_build_object('account_number', acct.account_number,
                            'new_balance', acct.balance);
end;
$$;

-- ----------------------------------------------------------------------------
-- Row-level security: users see only their own rows; admins see all.
-- No policies are granted to the anonymous role.
-- ----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.accounts enable row level security;
alter table public.transactions enable row level security;
alter table public.beneficiaries enable row level security;
alter table public.cards enable row level security;
alter table public.loans enable row level security;
alter table public.loan_payments enable row level security;
alter table public.notifications enable row level security;

-- profiles
drop policy if exists "profiles: read own or admin" on public.profiles;
create policy "profiles: read own or admin" on public.profiles
  for select to authenticated
  using (id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- user_roles (only admins may change roles)
drop policy if exists "user_roles: read own or admin" on public.user_roles;
create policy "user_roles: read own or admin" on public.user_roles
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "user_roles: admin manages" on public.user_roles;
create policy "user_roles: admin manages" on public.user_roles
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- accounts (balances change only via RPCs above, or by an admin)
drop policy if exists "accounts: read own or admin" on public.accounts;
create policy "accounts: read own or admin" on public.accounts
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "accounts: admin manages" on public.accounts;
create policy "accounts: admin manages" on public.accounts
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- transactions (written only by RPCs / triggers, or by an admin)
drop policy if exists "transactions: read own or admin" on public.transactions;
create policy "transactions: read own or admin" on public.transactions
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "transactions: admin manages" on public.transactions;
create policy "transactions: admin manages" on public.transactions
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- beneficiaries (full CRUD on your own)
drop policy if exists "beneficiaries: manage own" on public.beneficiaries;
create policy "beneficiaries: manage own" on public.beneficiaries
  for all to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'))
  with check (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

-- cards (read own; update own for freeze/limits; admins manage all)
drop policy if exists "cards: read own or admin" on public.cards;
create policy "cards: read own or admin" on public.cards
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "cards: update own" on public.cards;
create policy "cards: update own" on public.cards
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "cards: admin manages" on public.cards;
create policy "cards: admin manages" on public.cards
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- loans (apply as yourself with status pending; admins approve/manage)
drop policy if exists "loans: read own or admin" on public.loans;
create policy "loans: read own or admin" on public.loans
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "loans: apply as self" on public.loans;
create policy "loans: apply as self" on public.loans
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'pending');

drop policy if exists "loans: admin manages" on public.loans;
create policy "loans: admin manages" on public.loans
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- loan_payments
drop policy if exists "loan_payments: read own or admin" on public.loan_payments;
create policy "loan_payments: read own or admin" on public.loan_payments
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "loan_payments: admin manages" on public.loan_payments;
create policy "loan_payments: admin manages" on public.loan_payments
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- notifications (read/mark-read your own; admins may send)
drop policy if exists "notifications: read own or admin" on public.notifications;
create policy "notifications: read own or admin" on public.notifications
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "notifications: update own" on public.notifications;
create policy "notifications: update own" on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "notifications: admin manages" on public.notifications;
create policy "notifications: admin manages" on public.notifications
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- ----------------------------------------------------------------------------
-- Function permissions: signed-in users only, never anonymous/public.
-- ----------------------------------------------------------------------------
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
revoke execute on function public.generate_account_number() from public, anon, authenticated;
revoke execute on function public.transfer_funds(uuid, text, numeric, text) from public, anon;
revoke execute on function public.simulate_deposit(uuid, numeric, text) from public, anon;
revoke execute on function public.simulate_withdrawal(uuid, numeric, text) from public, anon;

grant execute on function public.has_role(uuid, public.app_role) to authenticated;
grant execute on function public.transfer_funds(uuid, text, numeric, text) to authenticated;
grant execute on function public.simulate_deposit(uuid, numeric, text) to authenticated;
grant execute on function public.simulate_withdrawal(uuid, numeric, text) to authenticated;

-- ============================================================================
-- MAKE YOURSELF ADMIN (run once, after signing up in the app):
--
--   insert into public.user_roles (user_id, role)
--   select id, 'admin' from auth.users where email = 'you@example.com'
--   on conflict (user_id, role) do nothing;
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Table privileges for signed-in users (RLS above restricts rows per user;
-- balances/transactions remain read-only, money moves only via the RPCs).
-- ----------------------------------------------------------------------------
grant select, update on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.accounts to authenticated;
grant select on public.transactions to authenticated;
grant select, insert, update, delete on public.beneficiaries to authenticated;
grant select, update on public.cards to authenticated;
grant select, insert on public.loans to authenticated;
grant select on public.loan_payments to authenticated;
grant select, update on public.notifications to authenticated;

-- ============================================================================
-- Phase 3 additions (also in db/phase3-loans.sql for existing projects)
-- ============================================================================
-- Approval tracking columns (missing from the original loans table).
alter table public.loans add column if not exists approved_at timestamptz;
alter table public.loans add column if not exists next_due_date date;

-- ----------------------------------------------------------------------------
-- repay_loan: signed-in user repays their own active loan from their account.
-- ----------------------------------------------------------------------------
create or replace function public.repay_loan(
  p_loan_id uuid,
  p_from_account_id uuid,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  loan_row public.loans%rowtype;
  acct public.accounts%rowtype;
  ref text := gen_random_uuid()::text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Repayment amount must be greater than zero.';
  end if;
  p_amount := round(p_amount, 2);

  select * into loan_row
  from public.loans
  where id = p_loan_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Loan not found.';
  end if;
  if loan_row.status <> 'active' then
    raise exception 'This loan is not active, so it cannot be repaid yet.';
  end if;
  if p_amount > loan_row.outstanding_balance then
    raise exception 'Repayment is more than the outstanding balance.';
  end if;

  select * into acct
  from public.accounts
  where id = p_from_account_id and user_id = auth.uid()
  for update;
  if not found then
    raise exception 'Account not found.';
  end if;
  if acct.status <> 'active' then
    raise exception 'Account is %.', acct.status;
  end if;
  if acct.balance < p_amount then
    raise exception 'Insufficient funds.';
  end if;

  update public.accounts
  set balance = balance - p_amount
  where id = acct.id
  returning * into acct;

  update public.loans
  set outstanding_balance = outstanding_balance - p_amount,
      status = case
        when outstanding_balance - p_amount <= 0 then 'paid_off'::public.loan_status
        else status
      end,
      next_due_date = case
        when outstanding_balance - p_amount <= 0 then null
        else (coalesce(next_due_date, current_date) + interval '1 month')::date
      end
  where id = loan_row.id
  returning * into loan_row;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description, reference)
  values
    (acct.id, acct.user_id, 'loan_repayment', -p_amount, acct.balance,
     'Loan repayment', ref);

  insert into public.loan_payments (loan_id, user_id, amount, paid_at)
  values (loan_row.id, loan_row.user_id, p_amount, now());

  insert into public.notifications (user_id, title, body)
  values (
    loan_row.user_id,
    case when loan_row.status = 'paid_off'
      then 'Loan paid off' else 'Loan repayment received' end,
    'You repaid $' || to_char(p_amount, 'FM999,999,990.00') ||
    '. Outstanding balance: $' ||
    to_char(loan_row.outstanding_balance, 'FM999,999,990.00') || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'amount', p_amount,
    'account_balance', acct.balance,
    'outstanding_balance', loan_row.outstanding_balance,
    'status', loan_row.status
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- approve_loan: admin only. Disburses principal into the loan account,
-- sets the outstanding balance to the total repayable, starts the schedule.
-- ----------------------------------------------------------------------------
create or replace function public.approve_loan(p_loan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  loan_row public.loans%rowtype;
  acct public.accounts%rowtype;
  total_repayable numeric(14, 2);
  ref text := gen_random_uuid()::text;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can approve loans.';
  end if;

  select * into loan_row
  from public.loans
  where id = p_loan_id
  for update;
  if not found then
    raise exception 'Loan not found.';
  end if;
  if loan_row.status not in ('pending', 'approved') then
    raise exception 'This loan cannot be approved from its current status.';
  end if;

  select * into acct
  from public.accounts
  where id = loan_row.account_id and user_id = loan_row.user_id
  for update;
  if not found then
    raise exception 'Loan account not found.';
  end if;
  if acct.status <> 'active' then
    raise exception 'Loan account is %.', acct.status;
  end if;

  total_repayable := round(loan_row.monthly_payment * loan_row.term_months, 2);

  update public.accounts
  set balance = balance + loan_row.principal
  where id = acct.id
  returning * into acct;

  update public.loans
  set status = 'active',
      outstanding_balance = total_repayable,
      approved_at = now(),
      next_due_date = (current_date + interval '1 month')::date
  where id = loan_row.id
  returning * into loan_row;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description, reference)
  values
    (acct.id, acct.user_id, 'loan_disbursement', loan_row.principal,
     acct.balance, 'Loan disbursement', ref);

  insert into public.notifications (user_id, title, body)
  values (
    loan_row.user_id,
    'Loan approved',
    'Your loan of $' || to_char(loan_row.principal, 'FM999,999,990.00') ||
    ' has been approved and paid into your account. Monthly repayment: $' ||
    to_char(loan_row.monthly_payment, 'FM999,999,990.00') || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'loan_id', loan_row.id,
    'status', loan_row.status,
    'principal', loan_row.principal,
    'outstanding_balance', loan_row.outstanding_balance,
    'account_balance', acct.balance,
    'next_due_date', loan_row.next_due_date
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- reject_loan: admin only, pending loans only.
-- ----------------------------------------------------------------------------
create or replace function public.reject_loan(p_loan_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  loan_row public.loans%rowtype;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can reject loans.';
  end if;

  select * into loan_row
  from public.loans
  where id = p_loan_id
  for update;
  if not found then
    raise exception 'Loan not found.';
  end if;
  if loan_row.status <> 'pending' then
    raise exception 'Only a pending loan can be rejected.';
  end if;

  update public.loans
  set status = 'rejected', outstanding_balance = 0, next_due_date = null
  where id = loan_row.id
  returning * into loan_row;

  insert into public.notifications (user_id, title, body)
  values (
    loan_row.user_id,
    'Loan application update',
    'Your loan application of $' ||
    to_char(loan_row.principal, 'FM999,999,990.00') ||
    ' was not approved this time.'
  );

  return jsonb_build_object('loan_id', loan_row.id, 'status', loan_row.status);
end;
$$;

-- Function permissions: signed-in users only, never anonymous/public.
revoke execute on function public.repay_loan(uuid, uuid, numeric) from public, anon;
revoke execute on function public.approve_loan(uuid) from public, anon;
revoke execute on function public.reject_loan(uuid) from public, anon;

grant execute on function public.repay_loan(uuid, uuid, numeric) to authenticated;
grant execute on function public.approve_loan(uuid) to authenticated;
grant execute on function public.reject_loan(uuid) to authenticated;

-- Table privileges (RLS restricts rows per user; re-granted for safety).
grant select, insert on public.loans to authenticated;
grant select on public.loan_payments to authenticated;
grant select, update on public.cards to authenticated;

-- ============================================================================
-- Phase 4 additions (also in db/phase4-admin.sql for existing projects)
-- ============================================================================
-- ============================================================================
-- Nova Bank Phase 4: admin panel database functions
--
-- HOW TO USE
--   Open the Nova Bank Supabase project, go to SQL Editor, paste this whole
--   file, and Run. It is safe to re-run.
--
-- These functions are admin only. Each one checks the admin role in the
-- database with has_role before changing anything. Signed-in customers can
-- call the functions, but the database rejects them if they are not admins.
-- Anonymous users cannot call them at all.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- admin_adjust_balance: admin credits or debits one account with a reason.
-- Positive p_amount adds money. Negative p_amount removes money.
-- The transaction enum has no adjustment value, so credits are recorded as
-- deposits and debits as withdrawals, with the reason in the description.
-- ----------------------------------------------------------------------------
create or replace function public.admin_adjust_balance(
  p_account_id uuid,
  p_amount numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts%rowtype;
  clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
  ref text := gen_random_uuid()::text;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can adjust balances.';
  end if;
  if p_amount is null or round(p_amount, 2) = 0 then
    raise exception 'Adjustment amount must not be zero.';
  end if;
  if clean_reason is null then
    raise exception 'A reason is required for a balance adjustment.';
  end if;
  p_amount := round(p_amount, 2);

  select * into acct
  from public.accounts
  where id = p_account_id
  for update;
  if not found then
    raise exception 'Account not found.';
  end if;
  if acct.status = 'closed' then
    raise exception 'Account is closed.';
  end if;
  if acct.balance + p_amount < 0 then
    raise exception 'Insufficient funds. This debit would take the balance below zero.';
  end if;

  update public.accounts
  set balance = balance + p_amount
  where id = acct.id
  returning * into acct;

  insert into public.transactions
    (account_id, user_id, type, amount, balance_after, description, reference)
  values
    (acct.id, acct.user_id,
     case when p_amount > 0 then 'deposit'::public.transaction_type
          else 'withdrawal'::public.transaction_type end,
     p_amount, acct.balance,
     'Admin adjustment: ' || clean_reason, ref);

  insert into public.notifications (user_id, title, body)
  values (
    acct.user_id,
    'Balance adjusted',
    case when p_amount > 0
      then 'A credit of $' || to_char(p_amount, 'FM999,999,990.00')
      else 'A debit of $' || to_char(abs(p_amount), 'FM999,999,990.00')
    end ||
    ' was applied to your ' || acct.account_type || ' account. Reason: ' ||
    clean_reason || '. New balance: $' ||
    to_char(acct.balance, 'FM999,999,990.00') || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'account_id', acct.id,
    'amount', p_amount,
    'new_balance', acct.balance,
    'status', acct.status
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- admin_set_account_status: admin freezes, unfreezes or closes an account.
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_account_status(
  p_account_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts%rowtype;
  next_status public.account_status;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can change account status.';
  end if;
  if p_status not in ('active', 'frozen', 'closed') then
    raise exception 'Account status must be active, frozen or closed.';
  end if;
  next_status := p_status::public.account_status;

  select * into acct
  from public.accounts
  where id = p_account_id
  for update;
  if not found then
    raise exception 'Account not found.';
  end if;

  if acct.status <> next_status then
    update public.accounts
    set status = next_status
    where id = acct.id
    returning * into acct;

    insert into public.notifications (user_id, title, body)
    values (
      acct.user_id,
      'Account status updated',
      'Your ' || acct.account_type || ' account ending ' ||
      right(acct.account_number, 4) || ' is now ' || acct.status || '.'
    );
  end if;

  return jsonb_build_object(
    'account_id', acct.id,
    'status', acct.status,
    'balance', acct.balance
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- admin_set_card_status: admin freezes, unfreezes or cancels a card.
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_card_status(
  p_card_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  card_row public.cards%rowtype;
  next_status public.card_status;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can change card status.';
  end if;
  if p_status not in ('active', 'frozen', 'cancelled') then
    raise exception 'Card status must be active, frozen or cancelled.';
  end if;
  next_status := p_status::public.card_status;

  select * into card_row
  from public.cards
  where id = p_card_id
  for update;
  if not found then
    raise exception 'Card not found.';
  end if;

  if card_row.status <> next_status then
    update public.cards
    set status = next_status
    where id = card_row.id
    returning * into card_row;

    insert into public.notifications (user_id, title, body)
    values (
      card_row.user_id,
      'Card status updated',
      'Your ' || card_row.card_type || ' card ending ' ||
      right(card_row.card_number, 4) || ' is now ' || card_row.status || '.'
    );
  end if;

  return jsonb_build_object(
    'card_id', card_row.id,
    'status', card_row.status
  );
end;
$$;

-- Function permissions: signed-in users only, never anonymous/public.
-- The admin check inside each function decides who may actually use them.
revoke execute on function public.admin_adjust_balance(uuid, numeric, text) from public, anon;
revoke execute on function public.admin_set_account_status(uuid, text) from public, anon;
revoke execute on function public.admin_set_card_status(uuid, text) from public, anon;

grant execute on function public.admin_adjust_balance(uuid, numeric, text) to authenticated;
grant execute on function public.admin_set_account_status(uuid, text) to authenticated;
grant execute on function public.admin_set_card_status(uuid, text) to authenticated;

-- Table read privileges for signed-in users. Row-level security restricts
-- customers to their own rows and lets admins read every row through the
-- existing admin policies on each table.
grant select on public.profiles to authenticated;
grant select on public.user_roles to authenticated;
grant select on public.accounts to authenticated;
grant select on public.transactions to authenticated;
grant select on public.beneficiaries to authenticated;
grant select on public.cards to authenticated;
grant select on public.loans to authenticated;
grant select on public.loan_payments to authenticated;
grant select on public.notifications to authenticated;

-- ============================================================================
-- MAKE YOURSELF ADMIN (run once, after signing up in the app):
-- Replace you@example.com with the email you signed up with, remove the
-- comment markers, and run these three lines.
--
--   insert into public.user_roles (user_id, role)
--   select id, 'admin' from auth.users where email = 'you@example.com'
--   on conflict (user_id, role) do nothing;
-- ============================================================================

-- ============================================================================
-- Phase 6: Pay, Grow, Earn, Account (also in db/phase6-pay-grow-earn.sql;
-- existing projects run that file, fresh setups get it from here)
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

-- ============================================================================
-- Phase 7: Admin-managed loan plans (also in db/phase7-loan-plans.sql)
-- ============================================================================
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

-- Phase 8: Admin-managed DPS and FDR plans (also in db/phase8-savings-plans.sql)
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

-- Phase 9: Admin-managed FAQs (also in db/phase9-faqs.sql)
-- ============================================================================
-- Nova Bank Phase 9: Admin-managed FAQ questions for the public FAQ section
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- This table is the single source for the public "FAQ Questions" section.
-- Questions, answers, categories, order and active state are managed in the
-- Admin Dashboard and read from this table on every page load, never
-- hardcoded in the frontend. Only active FAQs are visible to visitors.
-- ============================================================================

create table if not exists public.faqs (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  answer text not null,
  category text not null default 'General',
  is_active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists faqs_active_sort_idx
  on public.faqs (is_active, sort_order, created_at);

alter table public.faqs enable row level security;

-- Public FAQ section: anyone, signed in or not, may read ACTIVE FAQs only.
-- Inactive FAQs never show to website visitors.
drop policy if exists "faqs: public read active" on public.faqs;
create policy "faqs: public read active" on public.faqs
  for select to anon, authenticated
  using (is_active = true);

-- Admins see every FAQ (active and inactive) and manage them. Only the
-- admin role can add, edit, activate, deactivate or delete FAQs.
drop policy if exists "faqs: admin manages" on public.faqs;
create policy "faqs: admin manages" on public.faqs
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.faqs to anon, authenticated;
grant insert, update, delete on public.faqs to authenticated;

-- Seed the starting FAQs only when the table is empty, so re-running this
-- file never duplicates questions, resurrects deleted ones, or overwrites
-- admin edits. Answers describe the features actually in the app.
insert into public.faqs
  (question, answer, category, is_active, sort_order)
select seed.question, seed.answer, seed.category, seed.is_active,
       seed.sort_order
from (values
  ('How does it work with two wallets?',
   'Your Nova Bank account comes with two wallets: a checking wallet for everyday spending, transfers and payments, and a savings wallet for money you want to set aside. You can move money between your own wallets at any time from the Transfer page, and both balances show on your dashboard.',
   'Accounts', true, 1),
  ('Is there an option for manual Deposit?',
   'Yes. Open Banking in your dashboard and choose Add fund. You can pick a deposit method such as bank transfer, card or cash deposit, enter the amount, and choose which wallet to credit. The deposit appears in your transaction history straight away.',
   'Deposits & Withdrawals', true, 2),
  ('How to Withdraw Money?',
   'Open Banking in your dashboard and choose Withdraw. Select the wallet, enter the amount, and pick a withdrawal method such as bank transfer out, ATM cash or card payout. Confirm the details and the withdrawal is recorded in your transaction history.',
   'Deposits & Withdrawals', true, 3),
  ('How can I upgrade my Ranking?',
   'Nova Bank rewards activity with reward points. You earn points as you use your account, for example when you deposit or make transfers, and you can track your points under Earn, then Reward. Points can be redeemed into your checking wallet at 100 points to $1.',
   'Rewards & Referral', true, 4),
  ('How do the Referral Levels work?',
   'Under Earn, then Referral, you get your own referral code and link to share. When someone signs up with your code, you receive 500 reward points and they receive 100 points as a welcome extra. Your referral page shows your code, your link and the points you have earned from referrals.',
   'Rewards & Referral', true, 5),
  ('How do I create an account with Nova Bank?',
   'Tap Open your account on the home page and sign up with your name, email and a password. Your checking and savings wallets are created for you automatically, and new accounts start with a $10 welcome bonus in checking while savings starts at $0.',
   'Accounts', true, 6),
  ('How can I deposit money into my account?',
   'Sign in, open Banking, then Add fund. Choose the wallet to credit, enter the amount, select a deposit method, and confirm. Your balance updates and the deposit shows in your transaction history.',
   'Deposits & Withdrawals', true, 7),
  ('How do I subscribe to a savings plan?',
   'Browse the DPS and FDR plans in the Our Plans section on the home page and tap Subscribe on the plan you like. If you are signed in, the plan form opens with the amount filled in for you to confirm. You can also start a plan any time from Grow in your dashboard.',
   'Savings & Loans', true, 8),
  ('How is interest calculated on my savings?',
   'Each DPS and FDR plan shows its interest rate on its plan card in the Our Plans section, and that configured rate is what your plan uses. DPS plans build up through regular installments, while FDR plans lock in a fixed amount for a set term. The plan card shows the maturity value so you can see the expected outcome before you subscribe.',
   'Savings & Loans', true, 9),
  ('How can I apply for a loan?',
   'Use the Bank Loan Calculator on the home page to estimate repayments for each loan plan, then sign in and open Grow, then Loans, to apply. Enter the amount and term, choose the wallet to receive the funds, and submit. Your application is reviewed, and you can track its status and repayments on the Loans page.',
   'Savings & Loans', true, 10),
  ('How can I check my transaction history?',
   'Open Transaction in your dashboard to see your activity newest first. You can search by description and filter by wallet or type, such as money in, money out, transfers, deposits and withdrawals. The Statement page also lets you view a monthly statement for each wallet.',
   'Accounts', true, 11),
  ('How do I contact customer support?',
   'Sign in and open Support from the Account section of your dashboard menu. You can read common answers there or create a support ticket with your question, and track your tickets in the same place. The Contact Us button in this FAQ section takes you there too.',
   'Support', true, 12)
) as seed(question, answer, category, is_active, sort_order)
where not exists (select 1 from public.faqs);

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

-- ============================================================================
-- Phase 11: Profile pictures (also in db/phase11-profile-picture.sql)
-- ============================================================================

-- Where the public picture URL lives on each profile.
alter table public.profiles add column if not exists avatar_url text;

-- Customers already may update their own profile row (name, phone,
-- preferences). Re-grant so avatar_url updates work on older projects too;
-- the existing "profiles: update own" RLS policy still limits each
-- customer to their own row.
grant select, update on public.profiles to authenticated;

-- Public avatars bucket, 2 MB per file, images only. The app resizes
-- uploads to a small square before sending, so files stay well under this.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Anyone may view profile pictures.
drop policy if exists "avatars: public read" on storage.objects;
create policy "avatars: public read"
  on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'avatars');

-- A signed-in customer may upload only into their own folder,
-- for example "<user-id>/avatar.webp".
drop policy if exists "avatars: upload own" on storage.objects;
create policy "avatars: upload own"
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Replacing their own picture (the app uploads with upsert).
drop policy if exists "avatars: update own" on storage.objects;
create policy "avatars: update own"
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Removing their own picture.
drop policy if exists "avatars: delete own" on storage.objects;
create policy "avatars: delete own"
  on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ============================================================================
-- Phase 12: Multi-currency wallets (also in db/phase12-wallets.sql)
-- ============================================================================

-- Tables
-- ----------------------------------------------------------------------------
create table if not exists public.wallets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  currency text not null check (currency in ('EUR', 'GBP', 'BTC')),
  balance numeric(18, 8) not null default 0 check (balance >= 0),
  wallet_ref text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, currency)
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  currency text not null check (currency in ('EUR', 'GBP', 'BTC')),
  type text not null check (type in ('add', 'send', 'receive')),
  -- Signed: positive = money in, negative = money out.
  amount numeric(18, 8) not null check (amount <> 0),
  counterparty text,
  description text,
  reference text not null default gen_random_uuid()::text,
  balance_after numeric(18, 8) not null check (balance_after >= 0),
  created_at timestamptz not null default now()
);

create index if not exists wallets_user_id_idx
  on public.wallets (user_id);
create index if not exists wallet_transactions_user_created_idx
  on public.wallet_transactions (user_id, created_at desc);

drop trigger if exists wallets_touch on public.wallets;
create trigger wallets_touch before update on public.wallets
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------

-- Wallet reference shown on the card, for example EUR-8K2QX4, GBP-7M3P9D,
-- or a Bitcoin-style address for the crypto wallet.
create or replace function public.generate_wallet_ref(p_currency text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
begin
  loop
    if p_currency = 'BTC' then
      candidate := 'bc1q' || substr(md5(gen_random_uuid()::text), 1, 32);
    else
      candidate := p_currency || '-' ||
        upper(substr(md5(gen_random_uuid()::text), 1, 6));
    end if;
    exit when not exists (
      select 1 from public.wallets where wallet_ref = candidate
    );
  end loop;
  return candidate;
end;
$$;

-- Create the three wallets for a user if they do not exist yet.
create or replace function public.create_user_wallets(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cur text;
begin
  foreach cur in array array['EUR', 'GBP', 'BTC'] loop
    insert into public.wallets (user_id, currency, wallet_ref)
    values (p_user_id, cur, public.generate_wallet_ref(cur))
    on conflict (user_id, currency) do nothing;
  end loop;
end;
$$;

-- Amount text for notifications, for example 250.00 EUR or 0.01000000 BTC
-- with trailing zeros trimmed.
create or replace function public.format_wallet_amount(
  p_currency text,
  p_amount numeric
)
returns text
language sql
immutable
as $$
  select case
    when p_currency = 'BTC' then
      rtrim(rtrim(to_char(p_amount, 'FM999999990.00000000'), '0'), '.')
        || ' BTC'
    else to_char(p_amount, 'FM999,999,990.00') || ' ' || p_currency
  end;
$$;

-- ----------------------------------------------------------------------------
-- Wallet functions used by the app
-- ----------------------------------------------------------------------------

-- Called when the All wallet page loads: makes sure the signed-in customer
-- has EUR, GBP and BTC wallets, then returns them.
create or replace function public.ensure_wallets()
returns setof public.wallets
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  perform public.create_user_wallets(auth.uid());
  return query
    select * from public.wallets
    where user_id = auth.uid()
    order by currency;
end;
$$;

-- Add money to one of your own EUR, GBP or BTC wallets.
create or replace function public.add_wallet_funds(
  p_currency text,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wallet public.wallets%rowtype;
  ref text := gen_random_uuid()::text;
  cap numeric;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_currency not in ('EUR', 'GBP', 'BTC') then
    raise exception 'Unsupported wallet currency.';
  end if;
  cap := case when p_currency = 'BTC' then 5 else 100000 end;
  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(p_currency, cap);
  end if;
  p_amount := round(p_amount, case when p_currency = 'BTC' then 8 else 2 end);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;

  perform public.create_user_wallets(auth.uid());

  select * into wallet
  from public.wallets
  where user_id = auth.uid() and currency = p_currency
  for update;

  update public.wallets
  set balance = balance + p_amount
  where id = wallet.id
  returning * into wallet;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, description, reference, balance_after)
  values
    (auth.uid(), p_currency, 'add', p_amount, 'Money added', ref,
     wallet.balance);

  insert into public.notifications (user_id, title, body)
  values (
    auth.uid(),
    'Money added',
    'You added ' || public.format_wallet_amount(p_currency, p_amount) ||
    ' to your ' || p_currency || ' wallet.'
  );

  return jsonb_build_object(
    'reference', ref,
    'currency', p_currency,
    'amount', p_amount,
    'new_balance', wallet.balance,
    'wallet_ref', wallet.wallet_ref
  );
end;
$$;

-- Send money from your EUR, GBP or BTC wallet to another Nova Bank
-- customer, found by their account email address.
create or replace function public.send_wallet_funds(
  p_currency text,
  p_recipient_email text,
  p_amount numeric,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sender public.wallets%rowtype;
  recipient public.wallets%rowtype;
  recipient_id uuid;
  sender_email text;
  ref text := gen_random_uuid()::text;
  cap numeric;
  note text := nullif(trim(coalesce(p_description, '')), '');
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if p_currency not in ('EUR', 'GBP', 'BTC') then
    raise exception 'Unsupported wallet currency.';
  end if;
  cap := case when p_currency = 'BTC' then 5 else 100000 end;
  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(p_currency, cap);
  end if;
  p_amount := round(p_amount, case when p_currency = 'BTC' then 8 else 2 end);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;
  if p_recipient_email is null or trim(p_recipient_email) = '' then
    raise exception 'Enter the recipient email address.';
  end if;

  select id into recipient_id
  from public.profiles
  where lower(email) = lower(trim(p_recipient_email))
  limit 1;
  if recipient_id is null then
    select id into recipient_id
    from auth.users
    where lower(email) = lower(trim(p_recipient_email))
    limit 1;
  end if;
  if recipient_id is null then
    raise exception 'No Nova Bank customer found with that email address.';
  end if;
  if recipient_id = auth.uid() then
    raise exception 'You cannot send money to your own wallet.';
  end if;

  select email into sender_email
  from public.profiles where id = auth.uid();

  perform public.create_user_wallets(auth.uid());
  perform public.create_user_wallets(recipient_id);

  -- Lock both wallet rows in a fixed order so two customers sending to
  -- each other at the same moment cannot deadlock.
  perform 1 from public.wallets
  where currency = p_currency
    and user_id in (auth.uid(), recipient_id)
  order by user_id
  for update;

  select * into sender
  from public.wallets
  where user_id = auth.uid() and currency = p_currency;
  select * into recipient
  from public.wallets
  where user_id = recipient_id and currency = p_currency;

  if sender.balance < p_amount then
    raise exception 'Insufficient funds.';
  end if;

  update public.wallets
  set balance = balance - p_amount
  where id = sender.id
  returning * into sender;

  update public.wallets
  set balance = balance + p_amount
  where id = recipient.id
  returning * into recipient;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, counterparty, description,
     reference, balance_after)
  values
    (auth.uid(), p_currency, 'send', -p_amount,
     lower(trim(p_recipient_email)),
     coalesce(note, 'Sent to ' || lower(trim(p_recipient_email))),
     ref, sender.balance),
    (recipient_id, p_currency, 'receive', p_amount,
     sender_email,
     coalesce(note, 'Received from ' || coalesce(sender_email, 'a Nova Bank customer')),
     ref, recipient.balance);

  insert into public.notifications (user_id, title, body)
  values (
    recipient_id,
    'Money received',
    'You received ' || public.format_wallet_amount(p_currency, p_amount) ||
    ' into your ' || p_currency || ' wallet.'
  );

  return jsonb_build_object(
    'reference', ref,
    'currency', p_currency,
    'amount', p_amount,
    'recipient_email', lower(trim(p_recipient_email)),
    'new_balance', sender.balance
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Row-level security: read your own rows, admins read all. No direct writes
-- from the browser; balances move only through the functions above.
-- ----------------------------------------------------------------------------
alter table public.wallets enable row level security;
alter table public.wallet_transactions enable row level security;

drop policy if exists "wallets: read own or admin" on public.wallets;
create policy "wallets: read own or admin" on public.wallets
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

drop policy if exists "wallet_transactions: read own or admin"
  on public.wallet_transactions;
create policy "wallet_transactions: read own or admin"
  on public.wallet_transactions
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

revoke all on public.wallets from anon, authenticated;
revoke all on public.wallet_transactions from anon, authenticated;
grant select on public.wallets to authenticated;
grant select on public.wallet_transactions to authenticated;

revoke execute on function public.generate_wallet_ref(text)
  from public, anon, authenticated;
revoke execute on function public.create_user_wallets(uuid)
  from public, anon, authenticated;
revoke execute on function public.format_wallet_amount(text, numeric)
  from public, anon;
revoke execute on function public.ensure_wallets() from public, anon;
revoke execute on function public.add_wallet_funds(text, numeric)
  from public, anon;
revoke execute on function public.send_wallet_funds(text, text, numeric, text)
  from public, anon;

grant execute on function public.ensure_wallets() to authenticated;
grant execute on function public.add_wallet_funds(text, numeric)
  to authenticated;
grant execute on function public.send_wallet_funds(text, text, numeric, text)
  to authenticated;

-- ============================================================================
-- Nova Bank Phase 13: Admin-managed wallet types
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 12.
-- Safe to re-run. No DO blocks (the SQL editor in this project rejects them).
--
-- Wallet types (Euro, Pounds, Crypto, and any wallet the admin adds later)
-- are now data in public.wallet_types, managed from the Admin Dashboard,
-- never a hardcoded list in the frontend. The USD wallet stays exactly as
-- it is: the existing checking and savings accounts, so USD is reserved
-- and cannot be added as a wallet type.
--
-- How it behaves for customers:
--   * Every ACTIVE wallet type appears as a card on the All wallet page.
--     ensure_wallets() creates the customer's row for a new type the next
--     time they open that page, starting at zero.
--   * Deactivating a type hides its card. Balances are kept and come back
--     if the type is reactivated.
--   * Deleting a type removes its card from every dashboard and deletes
--     every customer's wallet (and balance) of that type, through the
--     foreign key cascade below. Wallet activity history is kept.
--   * Admins can also adjust or delete one customer's wallet through the
--     admin_adjust_wallet and admin_delete_wallet functions, which write
--     an activity record and notify the customer.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Wallet types catalogue
-- ----------------------------------------------------------------------------
create table if not exists public.wallet_types (
  id uuid primary key default gen_random_uuid(),
  -- Short uppercase code, for example EUR, GBP, BTC, NGN, ETH.
  -- USD is reserved for the default checking and savings accounts.
  code text not null unique
    check (code = upper(code) and code <> 'USD'
           and char_length(code) between 2 and 10),
  name text not null,
  symbol text not null check (char_length(symbol) between 1 and 4),
  decimals int not null default 2 check (decimals between 0 and 8),
  -- Colour preset key used by the frontend card, for example blue.
  gradient text not null default 'blue',
  -- Icon preset key used by the frontend card, for example euro.
  icon text,
  sort_order int not null default 0,
  is_active boolean not null default true,
  -- Optional per-transaction cap for add and send. Null uses the default
  -- cap: 100,000 for fiat-style wallets, 5 for high-decimal wallets.
  max_add_amount numeric check (max_add_amount is null or max_add_amount > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists wallet_types_active_sort_idx
  on public.wallet_types (is_active, sort_order, code);

drop trigger if exists wallet_types_touch on public.wallet_types;
create trigger wallet_types_touch before update on public.wallet_types
  for each row execute function public.touch_updated_at();

-- Seed the three Phase 12 wallets only when the table is empty, so
-- re-running this file never duplicates types, resurrects deleted ones
-- (unless every type was deleted), or overwrites admin edits.
insert into public.wallet_types
  (code, name, symbol, decimals, gradient, icon, sort_order, is_active)
select seed.code, seed.name, seed.symbol, seed.decimals, seed.gradient,
       seed.icon, seed.sort_order, seed.is_active
from (values
  ('EUR', 'Euro Wallet', '€', 2, 'blue', 'euro', 1, true),
  ('GBP', 'Pounds Wallet', '£', 2, 'violet', 'pound', 2, true),
  ('BTC', 'Crypto Wallet', '₿', 8, 'orange', 'bitcoin', 3, true)
) as seed(code, name, symbol, decimals, gradient, icon, sort_order, is_active)
where not exists (select 1 from public.wallet_types);

-- ----------------------------------------------------------------------------
-- Relax the Phase 12 currency checks and link wallets to wallet types.
-- The Phase 12 checks were created inline, so Postgres named them
-- wallets_currency_check and wallet_transactions_currency_check.
-- ----------------------------------------------------------------------------
alter table public.wallets
  drop constraint if exists wallets_currency_check;
alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_currency_check;

-- Allow admin adjustment activity rows.
alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_type_check
  check (type in ('add', 'send', 'receive', 'adjustment'));

-- A customer's wallet belongs to a wallet type. Deleting the type deletes
-- every customer wallet of that type. Activity history has no foreign key
-- to wallet_types, so it is retained after a type is deleted.
alter table public.wallets
  drop constraint if exists wallets_currency_fk;
alter table public.wallets
  add constraint wallets_currency_fk
  foreign key (currency) references public.wallet_types (code)
  on update cascade on delete cascade;

-- ----------------------------------------------------------------------------
-- Helpers, updated for admin-managed types
-- ----------------------------------------------------------------------------

-- Create a wallet row for every ACTIVE wallet type the user is missing.
-- Called on All wallet page load, so a wallet the admin just added shows
-- up on the customer's dashboard with a zero balance.
create or replace function public.create_user_wallets(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  cur text;
begin
  for cur in
    select code from public.wallet_types where is_active order by sort_order
  loop
    insert into public.wallets (user_id, currency, wallet_ref)
    values (p_user_id, cur, public.generate_wallet_ref(cur))
    on conflict (user_id, currency) do nothing;
  end loop;
end;
$$;

-- Amount text for notifications, using the wallet type's decimal places,
-- for example 250.00 EUR or 0.01 BTC with trailing zeros trimmed.
create or replace function public.format_wallet_amount(
  p_currency text,
  p_amount numeric
)
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  dec int;
begin
  select decimals into dec
  from public.wallet_types where code = p_currency;
  if dec is null then
    dec := case when p_currency = 'BTC' then 8 else 2 end;
  end if;
  if dec = 2 then
    return to_char(p_amount, 'FM999,999,990.00') || ' ' || p_currency;
  elsif dec = 0 then
    return to_char(p_amount, 'FM999,999,990') || ' ' || p_currency;
  else
    return rtrim(
             rtrim(
               to_char(p_amount,
                       'FM999999990.' || repeat('0', dec)),
               '0'),
             '.')
           || ' ' || p_currency;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- Wallet functions used by the app, now driven by wallet_types
-- ----------------------------------------------------------------------------

-- Called when the All wallet page loads: makes sure the signed-in customer
-- has a wallet for every active type, then returns those wallets.
-- Inactive types are hidden, so their rows are not returned.
create or replace function public.ensure_wallets()
returns setof public.wallets
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  perform public.create_user_wallets(auth.uid());
  return query
    select w.* from public.wallets w
    join public.wallet_types t on t.code = w.currency and t.is_active
    where w.user_id = auth.uid()
    order by t.sort_order, t.code;
end;
$$;

-- Add money to one of your own wallets. The wallet type must be active;
-- rounding and the cap come from the type the admin configured.
create or replace function public.add_wallet_funds(
  p_currency text,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wallet public.wallets%rowtype;
  wtype public.wallet_types%rowtype;
  ref text := gen_random_uuid()::text;
  cap numeric;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into wtype
  from public.wallet_types
  where code = p_currency and is_active;
  if not found then
    raise exception 'This wallet is not available right now.';
  end if;
  cap := coalesce(wtype.max_add_amount,
                  case when wtype.decimals > 2
                        and wtype.code not like 'USDT%'
                        and wtype.code not like 'USDC%'
                       then 5 else 100000 end);
  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(p_currency, cap);
  end if;
  p_amount := round(p_amount, wtype.decimals);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;

  perform public.create_user_wallets(auth.uid());

  select * into wallet
  from public.wallets
  where user_id = auth.uid() and currency = p_currency
  for update;

  update public.wallets
  set balance = balance + p_amount
  where id = wallet.id
  returning * into wallet;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, description, reference, balance_after)
  values
    (auth.uid(), p_currency, 'add', p_amount, 'Money added', ref,
     wallet.balance);

  insert into public.notifications (user_id, title, body)
  values (
    auth.uid(),
    'Money added',
    'You added ' || public.format_wallet_amount(p_currency, p_amount) ||
    ' to your ' || wtype.name || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'currency', p_currency,
    'amount', p_amount,
    'new_balance', wallet.balance,
    'wallet_ref', wallet.wallet_ref
  );
end;
$$;

-- Send money from your wallet to another Nova Bank customer, found by
-- their account email address. The wallet type must be active.
create or replace function public.send_wallet_funds(
  p_currency text,
  p_recipient_email text,
  p_amount numeric,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  sender public.wallets%rowtype;
  recipient public.wallets%rowtype;
  wtype public.wallet_types%rowtype;
  recipient_id uuid;
  sender_email text;
  ref text := gen_random_uuid()::text;
  cap numeric;
  note text := nullif(trim(coalesce(p_description, '')), '');
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into wtype
  from public.wallet_types
  where code = p_currency and is_active;
  if not found then
    raise exception 'This wallet is not available right now.';
  end if;
  cap := coalesce(wtype.max_add_amount,
                  case when wtype.decimals > 2
                        and wtype.code not like 'USDT%'
                        and wtype.code not like 'USDC%'
                       then 5 else 100000 end);
  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(p_currency, cap);
  end if;
  p_amount := round(p_amount, wtype.decimals);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;
  if p_recipient_email is null or trim(p_recipient_email) = '' then
    raise exception 'Enter the recipient email address.';
  end if;

  select id into recipient_id
  from public.profiles
  where lower(email) = lower(trim(p_recipient_email))
  limit 1;
  if recipient_id is null then
    select id into recipient_id
    from auth.users
    where lower(email) = lower(trim(p_recipient_email))
    limit 1;
  end if;
  if recipient_id is null then
    raise exception 'No Nova Bank customer found with that email address.';
  end if;
  if recipient_id = auth.uid() then
    raise exception 'You cannot send money to your own wallet.';
  end if;

  select email into sender_email
  from public.profiles where id = auth.uid();

  perform public.create_user_wallets(auth.uid());
  perform public.create_user_wallets(recipient_id);

  -- Lock both wallet rows in a fixed order so two customers sending to
  -- each other at the same moment cannot deadlock.
  perform 1 from public.wallets
  where currency = p_currency
    and user_id in (auth.uid(), recipient_id)
  order by user_id
  for update;

  select * into sender
  from public.wallets
  where user_id = auth.uid() and currency = p_currency;
  select * into recipient
  from public.wallets
  where user_id = recipient_id and currency = p_currency;

  if sender.balance < p_amount then
    raise exception 'Insufficient funds.';
  end if;

  update public.wallets
  set balance = balance - p_amount
  where id = sender.id
  returning * into sender;

  update public.wallets
  set balance = balance + p_amount
  where id = recipient.id
  returning * into recipient;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, counterparty, description,
     reference, balance_after)
  values
    (auth.uid(), p_currency, 'send', -p_amount,
     lower(trim(p_recipient_email)),
     coalesce(note, 'Sent to ' || lower(trim(p_recipient_email))),
     ref, sender.balance),
    (recipient_id, p_currency, 'receive', p_amount,
     sender_email,
     coalesce(note, 'Received from ' || coalesce(sender_email, 'a Nova Bank customer')),
     ref, recipient.balance);

  insert into public.notifications (user_id, title, body)
  values (
    recipient_id,
    'Money received',
    'You received ' || public.format_wallet_amount(p_currency, p_amount) ||
    ' into your ' || wtype.name || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'currency', p_currency,
    'amount', p_amount,
    'recipient_email', lower(trim(p_recipient_email)),
    'new_balance', sender.balance
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Admin control of individual customer wallets
-- ----------------------------------------------------------------------------

-- Credit or debit one customer's wallet. p_amount is signed: positive
-- credits, negative debits. The balance can never go below zero. Writes
-- an adjustment activity row and notifies the customer.
create or replace function public.admin_adjust_wallet(
  p_wallet_id uuid,
  p_amount numeric,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wallet public.wallets%rowtype;
  dec int;
  ref text := gen_random_uuid()::text;
  clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can adjust customer wallets.';
  end if;
  if clean_reason is null then
    raise exception 'Enter a reason for this adjustment.';
  end if;
  if p_amount is null or p_amount = 0 then
    raise exception 'Enter an amount greater than zero.';
  end if;

  select * into wallet
  from public.wallets
  where id = p_wallet_id
  for update;
  if not found then
    raise exception 'Wallet not found.';
  end if;

  select decimals into dec
  from public.wallet_types where code = wallet.currency;
  if dec is null then
    dec := case when wallet.currency = 'BTC' then 8 else 2 end;
  end if;
  p_amount := round(p_amount, dec);
  if p_amount = 0 then
    raise exception 'Enter an amount greater than zero.';
  end if;
  if wallet.balance + p_amount < 0 then
    raise exception 'Insufficient funds. This debit is more than the wallet balance.';
  end if;

  update public.wallets
  set balance = balance + p_amount
  where id = wallet.id
  returning * into wallet;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, counterparty, description,
     reference, balance_after)
  values
    (wallet.user_id, wallet.currency, 'adjustment', p_amount,
     'Nova Bank admin',
     'Admin adjustment: ' || clean_reason,
     ref, wallet.balance);

  insert into public.notifications (user_id, title, body)
  values (
    wallet.user_id,
    'Wallet adjusted',
    'Your ' || wallet.currency || ' wallet was ' ||
    case when p_amount > 0 then 'credited with ' else 'debited by ' end ||
    public.format_wallet_amount(wallet.currency, abs(p_amount)) ||
    '. Reason: ' || clean_reason
  );

  return jsonb_build_object(
    'reference', ref,
    'wallet_id', wallet.id,
    'user_id', wallet.user_id,
    'currency', wallet.currency,
    'amount', p_amount,
    'new_balance', wallet.balance
  );
end;
$$;

-- Delete one customer's wallet. Their activity history is retained, and
-- a fresh zero-balance wallet is created automatically the next time they
-- open the All wallet page while the wallet type is still active.
create or replace function public.admin_delete_wallet(p_wallet_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wallet public.wallets%rowtype;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can delete customer wallets.';
  end if;

  select * into wallet
  from public.wallets
  where id = p_wallet_id
  for update;
  if not found then
    raise exception 'Wallet not found.';
  end if;

  delete from public.wallets where id = wallet.id;

  insert into public.notifications (user_id, title, body)
  values (
    wallet.user_id,
    'Wallet removed',
    'Your ' || wallet.currency ||
    ' wallet was removed by Nova Bank admin.'
  );

  return jsonb_build_object(
    'wallet_id', wallet.id,
    'user_id', wallet.user_id,
    'currency', wallet.currency,
    'deleted_balance', wallet.balance
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Row-level security for wallet types: anyone may read ACTIVE types (the
-- All wallet page needs them), admins manage everything.
-- ----------------------------------------------------------------------------
alter table public.wallet_types enable row level security;

drop policy if exists "wallet_types: public read active"
  on public.wallet_types;
create policy "wallet_types: public read active" on public.wallet_types
  for select to anon, authenticated
  using (is_active = true);

drop policy if exists "wallet_types: admin manages" on public.wallet_types;
create policy "wallet_types: admin manages" on public.wallet_types
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

grant select on public.wallet_types to anon, authenticated;
grant insert, update, delete on public.wallet_types to authenticated;

revoke execute on function public.create_user_wallets(uuid)
  from public, anon, authenticated;
revoke execute on function public.format_wallet_amount(text, numeric)
  from public, anon;
revoke execute on function public.ensure_wallets() from public, anon;
revoke execute on function public.add_wallet_funds(text, numeric)
  from public, anon;
revoke execute on function public.send_wallet_funds(text, text, numeric, text)
  from public, anon;
revoke execute on function public.admin_adjust_wallet(uuid, numeric, text)
  from public, anon;
revoke execute on function public.admin_delete_wallet(uuid)
  from public, anon;

grant execute on function public.ensure_wallets() to authenticated;
grant execute on function public.add_wallet_funds(text, numeric)
  to authenticated;
grant execute on function public.send_wallet_funds(text, text, numeric, text)
  to authenticated;
grant execute on function public.admin_adjust_wallet(uuid, numeric, text)
  to authenticated;
grant execute on function public.admin_delete_wallet(uuid)
  to authenticated;

-- ============================================================================
-- Phase 14: Wallet upgrade (same content as db/phase14-wallet-upgrade.sql)
-- ============================================================================
-- ============================================================================
-- Nova Bank Phase 14: Wallet upgrade
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 12
-- (wallets) and Phase 13 (admin-managed wallet types). Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- What this adds:
--   * Wallet kinds: each wallet type is fiat or crypto. Crypto wallets
--     carry a network (for example TRC20, BEP20 or Bitcoin) and the
--     deposit address the admin sets on the wallet setup page. Admins can
--     add two or more crypto wallets, for example USDT-TRC20,
--     USDT-BEP20 and BTC, each with its own address.
--   * Account number format per wallet type, chosen by the admin:
--     standard (EUR-8K2QX4), numeric10 (10 digits), iban (IBAN style) or
--     crypto (address style). Existing customer references never change.
--   * Crypto Add money creates a pending deposit request. The balance is
--     only credited when an admin approves it in Admin, Wallets, Deposit
--     requests. Fiat wallets and USD still credit instantly.
--   * Convert between your own wallets and USD checking at the rate the
--     app shows, and send to other banks, both recorded in activity.
--     Rates are supplied by the app from public rate services and are
--     indicative on this simulated platform.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Extend wallet types with kind, network, deposit address, account format
-- and instructions. Codes may now contain a hyphen, for example
-- USDT-TRC20 or USDT-BEP20.
-- ----------------------------------------------------------------------------
alter table public.wallet_types
  add column if not exists kind text not null default 'fiat';
alter table public.wallet_types
  add column if not exists network text;
alter table public.wallet_types
  add column if not exists deposit_address text;
alter table public.wallet_types
  add column if not exists account_format text not null default 'standard';
alter table public.wallet_types
  add column if not exists instructions text;

alter table public.wallet_types
  drop constraint if exists wallet_types_code_check;
alter table public.wallet_types
  add constraint wallet_types_code_check
  check (code = upper(code) and code <> 'USD'
         and char_length(code) between 2 and 16
         and code ~ '^[A-Z0-9]+(-[A-Z0-9]+)*$');

alter table public.wallet_types
  drop constraint if exists wallet_types_kind_check;
alter table public.wallet_types
  add constraint wallet_types_kind_check
  check (kind in ('fiat', 'crypto'));

alter table public.wallet_types
  drop constraint if exists wallet_types_account_format_check;
alter table public.wallet_types
  add constraint wallet_types_account_format_check
  check (account_format in ('standard', 'numeric10', 'iban', 'crypto'));

-- The seeded Phase 12 crypto wallet becomes a crypto wallet on the
-- Bitcoin network with address-style references. Only the first run
-- changes it, so later admin edits are kept.
update public.wallet_types
set kind = 'crypto',
    network = coalesce(network, 'Bitcoin'),
    account_format = 'crypto'
where code = 'BTC' and kind = 'fiat';

-- Wallet activity gains conversion, external bank and deposit request rows.
alter table public.wallet_transactions
  drop constraint if exists wallet_transactions_type_check;
alter table public.wallet_transactions
  add constraint wallet_transactions_type_check
  check (type in ('add', 'send', 'receive', 'adjustment',
                  'convert_in', 'convert_out', 'external',
                  'deposit_request'));

-- ----------------------------------------------------------------------------
-- Wallet references by account format
-- ----------------------------------------------------------------------------
create or replace function public.generate_wallet_ref(
  p_currency text,
  p_format text default 'standard'
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  candidate text;
  digits text;
begin
  loop
    if p_format = 'numeric10' then
      candidate := (1000000000 + floor(random() * 9000000000))::bigint::text;
    elsif p_format = 'iban' then
      digits := (1000000000000000 + floor(random() * 9000000000000000))::bigint::text;
      candidate := replace(p_currency, '-', '') ||
        lpad((floor(random() * 100))::int::text, 2, '0') || ' ' ||
        substr(digits, 1, 4) || ' ' || substr(digits, 5, 4) || ' ' ||
        substr(digits, 9, 4) || ' ' || substr(digits, 13, 4);
    elsif p_format = 'crypto' then
      if p_currency like 'BTC%' then
        candidate := 'bc1q' || substr(md5(gen_random_uuid()::text), 1, 32);
      elsif p_currency like '%TRC20' or p_currency like 'TRX%' then
        candidate := 'T' || substr(md5(gen_random_uuid()::text), 1, 33);
      elsif p_currency like 'ETH%' or p_currency like '%BEP20'
            or p_currency like 'BNB%' then
        candidate := '0x' || substr(md5(gen_random_uuid()::text), 1, 40);
      else
        candidate := lower(replace(p_currency, '-', '')) || '1' ||
          substr(md5(gen_random_uuid()::text), 1, 32);
      end if;
    else
      candidate := p_currency || '-' ||
        upper(substr(md5(gen_random_uuid()::text), 1, 6));
    end if;
    exit when not exists (
      select 1 from public.wallets where wallet_ref = candidate
    );
  end loop;
  return candidate;
end;
$$;

-- The Phase 12 one-argument version would make one-argument calls
-- ambiguous now that the format argument has a default, so remove it.
drop function if exists public.generate_wallet_ref(text);

-- Create a wallet row for every ACTIVE wallet type the user is missing,
-- using the account format the admin chose for that type.
create or replace function public.create_user_wallets(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  wtype public.wallet_types%rowtype;
begin
  for wtype in
    select * from public.wallet_types where is_active order by sort_order
  loop
    insert into public.wallets (user_id, currency, wallet_ref)
    values (p_user_id, wtype.code,
            public.generate_wallet_ref(wtype.code, wtype.account_format))
    on conflict (user_id, currency) do nothing;
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Crypto deposit requests: pending until an admin approves
-- ----------------------------------------------------------------------------
create table if not exists public.deposit_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  currency text not null,
  amount numeric(18, 8) not null check (amount > 0),
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reference text not null unique default gen_random_uuid()::text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id)
);

create index if not exists deposit_requests_user_created_idx
  on public.deposit_requests (user_id, created_at desc);
create index if not exists deposit_requests_status_created_idx
  on public.deposit_requests (status, created_at desc);

alter table public.deposit_requests enable row level security;

drop policy if exists "deposit_requests: own or admin read"
  on public.deposit_requests;
create policy "deposit_requests: own or admin read"
  on public.deposit_requests
  for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));

revoke all on public.deposit_requests from anon, authenticated;
grant select on public.deposit_requests to authenticated;

-- Customer submits a crypto deposit after sending to the admin address.
-- No balance changes here: the request waits for admin approval.
create or replace function public.create_deposit_request(
  p_currency text,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wtype public.wallet_types%rowtype;
  request public.deposit_requests%rowtype;
  cap numeric;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into wtype
  from public.wallet_types
  where code = upper(trim(p_currency)) and is_active;
  if not found then
    raise exception 'This wallet is not available right now.';
  end if;
  if wtype.kind <> 'crypto' then
    raise exception 'Only crypto wallets use deposit requests.';
  end if;
  if wtype.deposit_address is null or trim(wtype.deposit_address) = '' then
    raise exception 'The deposit address for this wallet is being set up.';
  end if;
  cap := coalesce(wtype.max_add_amount,
                  case when wtype.decimals > 2
                        and wtype.code not like 'USDT%'
                        and wtype.code not like 'USDC%'
                       then 5 else 100000 end);
  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(wtype.code, cap);
  end if;
  p_amount := round(p_amount, wtype.decimals);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;

  perform public.create_user_wallets(auth.uid());

  insert into public.deposit_requests (user_id, currency, amount)
  values (auth.uid(), wtype.code, p_amount)
  returning * into request;

  insert into public.notifications (user_id, title, body)
  values (
    auth.uid(),
    'Deposit pending',
    'Your ' || public.format_wallet_amount(wtype.code, p_amount) ||
    ' deposit to your ' || wtype.name ||
    ' is pending, waiting for approval. This usually takes a few minutes.'
  );

  return jsonb_build_object(
    'id', request.id,
    'reference', request.reference,
    'currency', request.currency,
    'amount', request.amount,
    'status', request.status,
    'created_at', request.created_at
  );
end;
$$;

-- Admin approves a pending crypto deposit: credits the customer wallet.
create or replace function public.admin_approve_deposit(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  request public.deposit_requests%rowtype;
  wallet public.wallets%rowtype;
  wtype public.wallet_types%rowtype;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can approve deposits.';
  end if;

  select * into request
  from public.deposit_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Deposit request not found.';
  end if;
  if request.status <> 'pending' then
    raise exception 'This deposit request has already been %.', request.status;
  end if;

  select * into wtype
  from public.wallet_types where code = request.currency;
  if not found then
    raise exception 'This wallet type no longer exists, so the deposit cannot be credited. Reject the request instead.';
  end if;

  -- Make sure the customer wallet exists even if the type was
  -- deactivated after the request was made.
  insert into public.wallets (user_id, currency, wallet_ref)
  values (request.user_id, request.currency,
          public.generate_wallet_ref(
            request.currency,
            coalesce(wtype.account_format, 'standard')))
  on conflict (user_id, currency) do nothing;

  select * into wallet
  from public.wallets
  where user_id = request.user_id and currency = request.currency
  for update;

  update public.wallets
  set balance = balance + request.amount
  where id = wallet.id
  returning * into wallet;

  update public.deposit_requests
  set status = 'approved', reviewed_at = now(), reviewed_by = auth.uid()
  where id = request.id
  returning * into request;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, description, reference, balance_after)
  values
    (request.user_id, request.currency, 'add', request.amount,
     'Crypto deposit approved', request.reference, wallet.balance);

  insert into public.notifications (user_id, title, body)
  values (
    request.user_id,
    'Deposit approved',
    'Your ' || public.format_wallet_amount(request.currency, request.amount) ||
    ' deposit has been approved and credited to your ' ||
    coalesce(wtype.name, request.currency || ' wallet') || '.'
  );

  return jsonb_build_object(
    'id', request.id,
    'reference', request.reference,
    'status', request.status,
    'currency', request.currency,
    'amount', request.amount,
    'new_balance', wallet.balance
  );
end;
$$;

-- Admin rejects a pending crypto deposit: no credit.
create or replace function public.admin_reject_deposit(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  request public.deposit_requests%rowtype;
  wtype public.wallet_types%rowtype;
begin
  if not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can reject deposits.';
  end if;

  select * into request
  from public.deposit_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'Deposit request not found.';
  end if;
  if request.status <> 'pending' then
    raise exception 'This deposit request has already been %.', request.status;
  end if;

  select * into wtype
  from public.wallet_types where code = request.currency;

  update public.deposit_requests
  set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid()
  where id = request.id
  returning * into request;

  insert into public.notifications (user_id, title, body)
  values (
    request.user_id,
    'Deposit not approved',
    'Your ' || public.format_wallet_amount(request.currency, request.amount) ||
    ' deposit to your ' ||
    coalesce(wtype.name, request.currency || ' wallet') ||
    ' was not approved. Contact support if you need help.'
  );

  return jsonb_build_object(
    'id', request.id,
    'reference', request.reference,
    'status', request.status,
    'currency', request.currency,
    'amount', request.amount
  );
end;
$$;

-- Fiat Add money stays instant. Crypto wallets must go through the
-- pending deposit request flow above, so direct credit is refused here.
create or replace function public.add_wallet_funds(
  p_currency text,
  p_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  wallet public.wallets%rowtype;
  wtype public.wallet_types%rowtype;
  ref text := gen_random_uuid()::text;
  cap numeric;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into wtype
  from public.wallet_types
  where code = p_currency and is_active;
  if not found then
    raise exception 'This wallet is not available right now.';
  end if;
  if wtype.kind = 'crypto' then
    raise exception 'Crypto deposits are pending until admin approval. Use Add money on the wallet to submit your deposit.';
  end if;
  cap := coalesce(wtype.max_add_amount,
                  case when wtype.decimals > 2
                        and wtype.code not like 'USDT%'
                        and wtype.code not like 'USDC%'
                       then 5 else 100000 end);
  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(p_currency, cap);
  end if;
  p_amount := round(p_amount, wtype.decimals);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;

  perform public.create_user_wallets(auth.uid());

  select * into wallet
  from public.wallets
  where user_id = auth.uid() and currency = p_currency
  for update;

  update public.wallets
  set balance = balance + p_amount
  where id = wallet.id
  returning * into wallet;

  insert into public.wallet_transactions
    (user_id, currency, type, amount, description, reference, balance_after)
  values
    (auth.uid(), p_currency, 'add', p_amount, 'Money added', ref,
     wallet.balance);

  insert into public.notifications (user_id, title, body)
  values (
    auth.uid(),
    'Money added',
    'You added ' || public.format_wallet_amount(p_currency, p_amount) ||
    ' to your ' || wtype.name || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'currency', p_currency,
    'amount', p_amount,
    'new_balance', wallet.balance,
    'wallet_ref', wallet.wallet_ref
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Convert between your own wallets and USD checking.
-- p_rate is units of destination per 1 unit of source, as shown in the
-- app from public rate services. The destination amount must match the
-- rate within a small tolerance for rounding.
-- ----------------------------------------------------------------------------
create or replace function public.convert_wallet_funds(
  p_from_code text,
  p_to_code text,
  p_from_amount numeric,
  p_rate numeric,
  p_to_amount numeric
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  from_code text := upper(trim(coalesce(p_from_code, '')));
  to_code text := upper(trim(coalesce(p_to_code, '')));
  from_type public.wallet_types%rowtype;
  to_type public.wallet_types%rowtype;
  from_decimals int;
  to_decimals int;
  expected numeric;
  ref text := gen_random_uuid()::text;
  checking public.accounts%rowtype;
  from_wallet public.wallets%rowtype;
  to_wallet public.wallets%rowtype;
  from_balance numeric;
  to_balance numeric;
  from_name text;
  to_name text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if from_code = '' or to_code = '' or from_code = to_code then
    raise exception 'Choose two different wallets to convert between.';
  end if;
  if p_from_amount is null or p_from_amount <= 0
     or p_to_amount is null or p_to_amount <= 0
     or p_rate is null or p_rate <= 0 then
    raise exception 'Enter an amount greater than zero.';
  end if;

  if from_code = 'USD' then
    from_decimals := 2;
    from_name := 'USD Wallet';
  else
    select * into from_type from public.wallet_types
    where code = from_code and is_active;
    if not found then
      raise exception 'This wallet is not available right now.';
    end if;
    from_decimals := from_type.decimals;
    from_name := from_type.name;
  end if;

  if to_code = 'USD' then
    to_decimals := 2;
    to_name := 'USD Wallet';
  else
    select * into to_type from public.wallet_types
    where code = to_code and is_active;
    if not found then
      raise exception 'This wallet is not available right now.';
    end if;
    to_decimals := to_type.decimals;
    to_name := to_type.name;
  end if;

  p_from_amount := round(p_from_amount, from_decimals);
  p_to_amount := round(p_to_amount, to_decimals);
  if p_from_amount <= 0 or p_to_amount <= 0 then
    raise exception 'Enter an amount greater than zero.';
  end if;
  expected := p_from_amount * p_rate;
  if abs(p_to_amount - expected) >
     greatest(0.02, expected * 0.02) + power(10, -to_decimals) then
    raise exception 'The conversion rate has changed. Refresh the rate and try again.';
  end if;

  perform public.create_user_wallets(auth.uid());

  -- Lock every row we will touch in a fixed code order.
  if from_code < to_code then
    if from_code = 'USD' then
      select * into checking from public.accounts
      where user_id = auth.uid() and account_type = 'checking' for update;
    else
      select * into from_wallet from public.wallets
      where user_id = auth.uid() and currency = from_code for update;
    end if;
    if to_code = 'USD' then
      select * into checking from public.accounts
      where user_id = auth.uid() and account_type = 'checking' for update;
    else
      select * into to_wallet from public.wallets
      where user_id = auth.uid() and currency = to_code for update;
    end if;
  else
    if to_code = 'USD' then
      select * into checking from public.accounts
      where user_id = auth.uid() and account_type = 'checking' for update;
    else
      select * into to_wallet from public.wallets
      where user_id = auth.uid() and currency = to_code for update;
    end if;
    if from_code = 'USD' then
      select * into checking from public.accounts
      where user_id = auth.uid() and account_type = 'checking' for update;
    else
      select * into from_wallet from public.wallets
      where user_id = auth.uid() and currency = from_code for update;
    end if;
  end if;

  -- Debit the source.
  if from_code = 'USD' then
    if checking.id is null then
      raise exception 'Checking account not found.';
    end if;
    if checking.status <> 'active' then
      raise exception 'Your checking account is %.', checking.status;
    end if;
    if checking.balance < p_from_amount then
      raise exception 'Insufficient funds.';
    end if;
    update public.accounts
    set balance = balance - p_from_amount
    where id = checking.id
    returning * into checking;
    from_balance := checking.balance;
    insert into public.transactions
      (account_id, user_id, type, amount, balance_after, description,
       reference)
    values
      (checking.id, auth.uid(), 'transfer_out', -p_from_amount,
       checking.balance, 'Converted to ' || to_name, ref);
  else
    if from_wallet.id is null then
      raise exception 'Wallet not found.';
    end if;
    if from_wallet.balance < p_from_amount then
      raise exception 'Insufficient funds.';
    end if;
    update public.wallets
    set balance = balance - p_from_amount
    where id = from_wallet.id
    returning * into from_wallet;
    from_balance := from_wallet.balance;
    insert into public.wallet_transactions
      (user_id, currency, type, amount, counterparty, description,
       reference, balance_after)
    values
      (auth.uid(), from_code, 'convert_out', -p_from_amount, to_code,
       'Converted to ' || to_name, ref, from_wallet.balance);
  end if;

  -- Credit the destination.
  if to_code = 'USD' then
    if checking.id is null then
      raise exception 'Checking account not found.';
    end if;
    if checking.status <> 'active' then
      raise exception 'Your checking account is %.', checking.status;
    end if;
    update public.accounts
    set balance = balance + p_to_amount
    where id = checking.id
    returning * into checking;
    to_balance := checking.balance;
    insert into public.transactions
      (account_id, user_id, type, amount, balance_after, description,
       reference)
    values
      (checking.id, auth.uid(), 'transfer_in', p_to_amount,
       checking.balance, 'Converted from ' || from_name, ref);
  else
    if to_wallet.id is null then
      raise exception 'Wallet not found.';
    end if;
    update public.wallets
    set balance = balance + p_to_amount
    where id = to_wallet.id
    returning * into to_wallet;
    to_balance := to_wallet.balance;
    insert into public.wallet_transactions
      (user_id, currency, type, amount, counterparty, description,
       reference, balance_after)
    values
      (auth.uid(), to_code, 'convert_in', p_to_amount, from_code,
       'Converted from ' || from_name, ref, to_wallet.balance);
  end if;

  insert into public.notifications (user_id, title, body)
  values (
    auth.uid(),
    'Conversion complete',
    'You converted ' ||
    public.format_wallet_amount(from_code, p_from_amount) || ' to ' ||
    public.format_wallet_amount(to_code, p_to_amount) || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'from_code', from_code,
    'to_code', to_code,
    'from_amount', p_from_amount,
    'to_amount', p_to_amount,
    'rate', p_rate,
    'from_balance', from_balance,
    'to_balance', to_balance
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Send to another bank: debits USD checking or a wallet and records the
-- external transfer for the transaction slip.
-- ----------------------------------------------------------------------------
create or replace function public.send_external(
  p_code text,
  p_amount numeric,
  p_bank_name text,
  p_account_name text,
  p_account_number text,
  p_country text,
  p_description text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  code text := upper(trim(coalesce(p_code, '')));
  wtype public.wallet_types%rowtype;
  checking public.accounts%rowtype;
  wallet public.wallets%rowtype;
  ref text := gen_random_uuid()::text;
  decimals int;
  cap numeric;
  new_balance numeric;
  bank_name text := nullif(trim(coalesce(p_bank_name, '')), '');
  account_name text := nullif(trim(coalesce(p_account_name, '')), '');
  account_number text := nullif(trim(coalesce(p_account_number, '')), '');
  country text := nullif(trim(coalesce(p_country, '')), '');
  note text := nullif(trim(coalesce(p_description, '')), '');
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if bank_name is null or char_length(bank_name) > 80 then
    raise exception 'Enter the bank name.';
  end if;
  if account_name is null or char_length(account_name) > 80 then
    raise exception 'Enter the account holder name.';
  end if;
  if account_number is null
     or account_number !~ '^[A-Za-z0-9][A-Za-z0-9 -]{3,33}$' then
    raise exception 'Enter a valid account number.';
  end if;
  if country is null or char_length(country) > 60 then
    raise exception 'Enter the country.';
  end if;

  if code = 'USD' then
    decimals := 2;
    cap := 100000;
  else
    select * into wtype from public.wallet_types
    where code = code and is_active;
    if not found then
      raise exception 'This wallet is not available right now.';
    end if;
    decimals := wtype.decimals;
    cap := coalesce(wtype.max_add_amount,
                    case when wtype.decimals > 2
                          and wtype.code not like 'USDT%'
                          and wtype.code not like 'USDC%'
                         then 5 else 100000 end);
  end if;

  if p_amount is null or p_amount <= 0 or p_amount > cap then
    raise exception 'Amount must be greater than zero and no more than %.',
      public.format_wallet_amount(code, cap);
  end if;
  p_amount := round(p_amount, decimals);
  if p_amount <= 0 then
    raise exception 'Amount must be greater than zero.';
  end if;

  if code = 'USD' then
    select * into checking from public.accounts
    where user_id = auth.uid() and account_type = 'checking' for update;
    if not found then
      raise exception 'Checking account not found.';
    end if;
    if checking.status <> 'active' then
      raise exception 'Your checking account is %.', checking.status;
    end if;
    if checking.balance < p_amount then
      raise exception 'Insufficient funds.';
    end if;
    update public.accounts
    set balance = balance - p_amount
    where id = checking.id
    returning * into checking;
    new_balance := checking.balance;
    insert into public.transactions
      (account_id, user_id, type, amount, balance_after, description,
       counterparty_account_number, reference)
    values
      (checking.id, auth.uid(), 'withdrawal', -p_amount, checking.balance,
       coalesce(note, 'Transfer to ' || bank_name || ' - ' || account_name),
       account_number, ref);
  else
    perform public.create_user_wallets(auth.uid());
    select * into wallet from public.wallets
    where user_id = auth.uid() and currency = code for update;
    if not found then
      raise exception 'Wallet not found.';
    end if;
    if wallet.balance < p_amount then
      raise exception 'Insufficient funds.';
    end if;
    update public.wallets
    set balance = balance - p_amount
    where id = wallet.id
    returning * into wallet;
    new_balance := wallet.balance;
    insert into public.wallet_transactions
      (user_id, currency, type, amount, counterparty, description,
       reference, balance_after)
    values
      (auth.uid(), code, 'external', -p_amount,
       bank_name || ' - ' || account_name || ' - ' || account_number,
       coalesce(note, 'Transfer to ' || bank_name || ' - ' || account_name),
       ref, wallet.balance);
  end if;

  insert into public.notifications (user_id, title, body)
  values (
    auth.uid(),
    'Transfer successful',
    'You sent ' || public.format_wallet_amount(code, p_amount) ||
    ' to ' || account_name || ' at ' || bank_name || '.'
  );

  return jsonb_build_object(
    'reference', ref,
    'currency', code,
    'amount', p_amount,
    'bank_name', bank_name,
    'account_name', account_name,
    'account_number', account_number,
    'country', country,
    'new_balance', new_balance
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- Function permissions
-- ----------------------------------------------------------------------------
revoke execute on function public.generate_wallet_ref(text, text)
  from public, anon, authenticated;
revoke execute on function public.create_deposit_request(text, numeric)
  from public, anon;
revoke execute on function public.admin_approve_deposit(uuid)
  from public, anon;
revoke execute on function public.admin_reject_deposit(uuid)
  from public, anon;
revoke execute on function public.convert_wallet_funds(text, text, numeric, numeric, numeric)
  from public, anon;
revoke execute on function public.send_external(text, numeric, text, text, text, text, text)
  from public, anon;

grant execute on function public.create_deposit_request(text, numeric)
  to authenticated;
grant execute on function public.admin_approve_deposit(uuid)
  to authenticated;
grant execute on function public.admin_reject_deposit(uuid)
  to authenticated;
grant execute on function public.convert_wallet_funds(text, text, numeric, numeric, numeric)
  to authenticated;
grant execute on function public.send_external(text, numeric, text, text, text, text, text)
  to authenticated;

-- ============================================================================
-- Nova Bank Phase 15: Admin controls for DPS, FDR, rewards, notifications,
-- support tickets and ID verification
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 6
-- (Pay, Grow, Earn). Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- What this adds:
--   * Support tickets gain an admin reply; ID verifications gain an admin
--     note and review time; business accounts can be suspended.
--   * Admin-only database functions for DPS installments, completion,
--     cancellation and adjustment; FDR maturity, break and cancellation;
--     reward point adjustments; sending notifications to one customer or
--     everyone; replying to support tickets; and reviewing ID checks.
--     Every function checks has_role(admin) itself, moves money and writes
--     the transaction and notification rows in one transaction, so the
--     browser never edits balances directly.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Section 1: New columns and the business account suspended status
-- ----------------------------------------------------------------------------
alter table public.support_tickets
  add column if not exists admin_reply text;
alter table public.support_tickets
  add column if not exists replied_at timestamptz;
alter table public.id_verifications
  add column if not exists admin_note text;
alter table public.id_verifications
  add column if not exists reviewed_at timestamptz;

alter table public.business_accounts
  drop constraint if exists business_accounts_status_check;
alter table public.business_accounts
  add constraint business_accounts_status_check
  check (status in ('active', 'pending', 'suspended'));

-- ----------------------------------------------------------------------------
-- Section 2: Admin DPS action
--   installment: debit one monthly installment; on the final installment
--     the plan completes and the maturity value is credited at once.
--     Maturity = monthly * ((1 + r)^tenure - 1) / r * (1 + r), r = rate/12,
--     the same formula the app shows.
--   complete: credit maturity scaled by accumulated / (monthly * tenure).
--   cancel: refund the accumulated amount. adjust: change accumulated only.
-- ----------------------------------------------------------------------------
create or replace function public.admin_dps_action(p_dps_id uuid, p_action text, p_amount numeric default null)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  dps public.dps_plans%rowtype; acct public.accounts%rowtype;
  payout numeric := 0; projected numeric; r numeric; descr text;
  note_title text; note_body text; ref text := gen_random_uuid()::text;
  new_status text; new_accum numeric; new_paid int; new_due date;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.'; end if;
  if p_action is null or p_action not in ('installment', 'complete', 'cancel', 'adjust') then
    raise exception 'Unknown DPS action.'; end if;
  select * into dps from public.dps_plans where id = p_dps_id for update;
  if not found then raise exception 'DPS plan not found.'; end if;
  select * into acct from public.accounts where id = dps.account_id for update;
  if not found then raise exception 'Account not found.'; end if;
  if p_action <> 'adjust' and dps.status <> 'active' then
    raise exception 'Only an active DPS plan can do that.'; end if;
  new_status := dps.status; new_accum := dps.accumulated;
  new_paid := dps.installments_paid; new_due := dps.next_due_date;
  r := dps.interest_rate / 12;
  projected := case when r = 0 then dps.monthly_amount * dps.tenure_months
    else round(dps.monthly_amount * ((power(1 + r, dps.tenure_months) - 1) / r) * (1 + r), 2) end;
  if p_action = 'installment' then
    if acct.status <> 'active' then raise exception 'Account is %.', acct.status; end if;
    if acct.balance < dps.monthly_amount then
      raise exception 'Insufficient funds for the DPS installment.'; end if;
    update public.accounts set balance = balance - dps.monthly_amount, updated_at = now()
    where id = acct.id returning * into acct;
    insert into public.transactions (account_id, user_id, type, amount, balance_after, description, reference)
    values (acct.id, dps.user_id, 'withdrawal', -dps.monthly_amount, acct.balance, 'DPS installment (admin)', ref);
    new_paid := new_paid + 1; new_accum := new_accum + dps.monthly_amount;
    if new_paid >= dps.tenure_months then
      payout := projected; descr := 'DPS maturity payout';
      new_status := 'completed'; new_due := null;
      note_title := 'DPS matured';
      note_body := 'Your DPS plan is complete. $' || to_char(payout, 'FM999999990.00') || ' was credited to your account.';
    else
      new_due := (coalesce(dps.next_due_date, current_date) + interval '1 month')::date;
      note_title := 'DPS installment paid';
      note_body := 'An installment of $' || to_char(dps.monthly_amount, 'FM999999990.00') || ' was paid into your DPS plan.';
    end if;
  elsif p_action = 'complete' then
    payout := case when dps.accumulated <= 0 then 0
      else round(projected * dps.accumulated / (dps.monthly_amount * dps.tenure_months), 2) end;
    descr := 'DPS maturity payout'; new_status := 'completed'; new_due := null;
    note_title := 'DPS completed';
    note_body := 'Your DPS plan was completed. $' || to_char(payout, 'FM999999990.00') || ' was credited to your account.';
  elsif p_action = 'cancel' then
    payout := dps.accumulated; descr := 'DPS cancellation refund';
    new_status := 'cancelled'; new_due := null;
    note_title := 'DPS cancelled';
    note_body := 'Your DPS plan was cancelled. $' || to_char(payout, 'FM999999990.00') || ' was refunded to your account.';
  else -- adjust
    if p_amount is null or p_amount = 0 then
      raise exception 'Enter a non-zero adjustment amount.'; end if;
    new_accum := greatest(0, dps.accumulated + p_amount);
    note_title := 'DPS adjusted';
    note_body := 'Your DPS accumulated amount was adjusted by ' ||
      (case when p_amount > 0 then '+$' else '-$' end) || to_char(abs(p_amount), 'FM999999990.00') ||
      '. It is now $' || to_char(new_accum, 'FM999999990.00') || '.';
  end if;
  if payout > 0 then
    update public.accounts set balance = balance + payout, updated_at = now()
    where id = acct.id returning * into acct;
    insert into public.transactions (account_id, user_id, type, amount, balance_after, description, reference)
    values (acct.id, dps.user_id, 'deposit', payout, acct.balance, descr, ref);
  end if;
  update public.dps_plans set status = new_status, accumulated = new_accum,
    installments_paid = new_paid, next_due_date = new_due,
    updated_at = now() where id = dps.id;
  insert into public.notifications (user_id, title, body) values (dps.user_id, note_title, note_body);
  return jsonb_build_object('id', dps.id, 'action', p_action, 'status', new_status,
    'accumulated', new_accum, 'installments_paid', new_paid,
    'payout', payout, 'balance', acct.balance);
end;
$$;
revoke execute on function public.admin_dps_action(uuid, text, numeric) from public, anon;
grant execute on function public.admin_dps_action(uuid, text, numeric) to authenticated;

-- ----------------------------------------------------------------------------
-- Section 3: Admin FDR action
--   mature: credit the maturity value. break / cancel: refund the
--   principal. The deposit is closed either way.
-- ----------------------------------------------------------------------------
create or replace function public.admin_fdr_action(
  p_fdr_id uuid, p_action text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  fdr public.fdr_deposits%rowtype;
  acct public.accounts%rowtype;
  payout numeric;
  descr text;
  ref text := gen_random_uuid()::text;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_action is null or p_action not in ('mature', 'break', 'cancel') then
    raise exception 'Unknown FDR action.';
  end if;
  select * into fdr from public.fdr_deposits where id = p_fdr_id for update;
  if not found then raise exception 'FDR deposit not found.'; end if;
  select * into acct from public.accounts where id = fdr.account_id for update;
  if not found then raise exception 'Account not found.'; end if;
  if fdr.status <> 'active' then
    raise exception 'Only an active FDR deposit can do that.';
  end if;
  payout := case when p_action = 'mature' then fdr.maturity_value
    else fdr.principal end;
  descr := case p_action when 'mature' then 'FDR maturity payout'
    when 'break' then 'FDR break refund'
    else 'FDR cancellation refund' end;
  if payout > 0 then
    update public.accounts set balance = balance + payout,
      updated_at = now() where id = acct.id returning * into acct;
    insert into public.transactions
      (account_id, user_id, type, amount, balance_after, description, reference)
    values (acct.id, fdr.user_id, 'deposit', payout, acct.balance, descr, ref);
  end if;
  update public.fdr_deposits set status = 'closed', closed_at = now(),
    updated_at = now() where id = fdr.id;
  insert into public.notifications (user_id, title, body) values
    (fdr.user_id, 'FDR closed', 'Your fixed deposit was closed. $' ||
     to_char(payout, 'FM999999990.00') || ' was credited to your account.');
  return jsonb_build_object('id', fdr.id, 'action', p_action,
    'status', 'closed', 'payout', payout, 'balance', acct.balance);
end;
$$;
revoke execute on function public.admin_fdr_action(uuid, text)
  from public, anon;
grant execute on function public.admin_fdr_action(uuid, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 4: Admin reward point adjustment (signed, reason required,
-- the customer's total can never go below zero)
-- ----------------------------------------------------------------------------
create or replace function public.admin_adjust_rewards(
  p_user_id uuid, p_points int, p_reason text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  balance_pts int;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_points is null or p_points = 0 then
    raise exception 'Enter a non-zero number of points.';
  end if;
  if p_reason is null or trim(p_reason) = '' then
    raise exception 'Enter a reason for the adjustment.';
  end if;
  perform 1 from public.profiles where id = p_user_id for update;
  if not found then raise exception 'User not found.'; end if;
  select coalesce(sum(points), 0) into balance_pts
  from public.rewards where user_id = p_user_id;
  if balance_pts + p_points < 0 then
    raise exception 'That would take the points balance below zero.';
  end if;
  insert into public.rewards (user_id, points, reason, reference)
  values (p_user_id, p_points, trim(p_reason),
    'admin:' || gen_random_uuid()::text);
  insert into public.notifications (user_id, title, body) values
    (p_user_id, 'Reward points updated', 'Your reward points were adjusted by ' ||
     (case when p_points > 0 then '+' else '' end) || p_points ||
     ' points: ' || trim(p_reason) || '.');
  return jsonb_build_object('user_id', p_user_id, 'points', p_points,
    'points_balance', balance_pts + p_points);
end;
$$;
revoke execute on function public.admin_adjust_rewards(uuid, int, text)
  from public, anon;
grant execute on function public.admin_adjust_rewards(uuid, int, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 5: Admin send notification
--   p_user_id null sends to every customer; otherwise one customer.
-- ----------------------------------------------------------------------------
create or replace function public.admin_send_notification(
  p_user_id uuid, p_title text, p_body text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  sent int;
  body_text text := nullif(trim(coalesce(p_body, '')), '');
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_title is null or trim(p_title) = '' then
    raise exception 'Enter a notification title.';
  end if;
  if p_user_id is null then
    insert into public.notifications (user_id, title, body)
    select id, trim(p_title), body_text from public.profiles;
    get diagnostics sent = row_count;
  else
    if not exists (select 1 from public.profiles where id = p_user_id) then
      raise exception 'User not found.';
    end if;
    insert into public.notifications (user_id, title, body)
    values (p_user_id, trim(p_title), body_text);
    sent := 1;
  end if;
  return jsonb_build_object('sent', sent, 'title', trim(p_title));
end;
$$;
revoke execute on function public.admin_send_notification(uuid, text, text)
  from public, anon;
grant execute on function public.admin_send_notification(uuid, text, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 6: Admin reply to a support ticket
--   The reply may be left empty only when the status changes; an empty
--   reply keeps the previous reply and its time.
-- ----------------------------------------------------------------------------
create or replace function public.admin_reply_support(
  p_ticket_id uuid, p_reply text, p_status text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  ticket public.support_tickets%rowtype;
  reply text := trim(coalesce(p_reply, ''));
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_status is null or p_status not in ('open', 'in_progress', 'resolved', 'closed') then
    raise exception 'Unknown support ticket status.';
  end if;
  select * into ticket from public.support_tickets
  where id = p_ticket_id for update;
  if not found then raise exception 'Support ticket not found.'; end if;
  if reply = '' and p_status = ticket.status then
    raise exception 'Enter a reply or change the status.';
  end if;
  update public.support_tickets set
    admin_reply = case when reply <> '' then reply else admin_reply end,
    replied_at = case when reply <> '' then now() else replied_at end,
    status = p_status, updated_at = now()
  where id = ticket.id;
  insert into public.notifications (user_id, title, body) values
    (ticket.user_id, 'Support update',
     case when reply <> '' then reply
       else 'Your support ticket "' || ticket.subject || '" is now ' ||
         replace(p_status, '_', ' ') || '.' end);
  return jsonb_build_object('id', ticket.id, 'status', p_status);
end;
$$;
revoke execute on function public.admin_reply_support(uuid, text, text)
  from public, anon;
grant execute on function public.admin_reply_support(uuid, text, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 7: Admin review an ID verification
-- ----------------------------------------------------------------------------
create or replace function public.admin_review_id(
  p_id uuid, p_status text, p_note text)
returns jsonb language plpgsql security definer set search_path = public
as $$
declare
  idv public.id_verifications%rowtype;
  note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_status is null or p_status not in ('approved', 'rejected', 'pending') then
    raise exception 'Unknown ID verification status.';
  end if;
  select * into idv from public.id_verifications where id = p_id for update;
  if not found then raise exception 'ID verification not found.'; end if;
  update public.id_verifications set status = p_status, admin_note = note,
    reviewed_at = now(), updated_at = now()
  where id = idv.id;
  insert into public.notifications (user_id, title, body) values
    (idv.user_id, 'ID verification update',
     'Your ID verification is now ' || p_status || '.' ||
     case when note is not null then ' ' || note else '' end);
  return jsonb_build_object('id', idv.id, 'status', p_status);
end;
$$;
revoke execute on function public.admin_review_id(uuid, text, text)
  from public, anon;
grant execute on function public.admin_review_id(uuid, text, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 8: Grants re-asserted. RLS restricts rows; these let the
-- signed-in role reach the tables. Rewards stay read-only from the
-- browser; points are written by functions only. The only anonymous
-- access remains reading active payment links.
-- ----------------------------------------------------------------------------
grant select, insert, update, delete on public.payment_links to authenticated;
grant select on public.payment_links to anon;
grant select, insert, update, delete on public.dps_plans to authenticated;
grant select, insert, update, delete on public.fdr_deposits to authenticated;
grant select on public.rewards to authenticated;
grant select, insert, update, delete on public.business_accounts to authenticated;
grant select, insert, update on public.support_tickets to authenticated;
grant select, insert, update on public.id_verifications to authenticated;
grant select, insert, update on public.notifications to authenticated;

-- ============================================================================
-- Phase 16: Admin user management (also in db/phase16-user-management.sql)
-- ============================================================================

-- ============================================================================
-- Nova Bank Phase 16: Admin user management
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 15.
-- Safe to re-run. No DO blocks.
-- Sections are short so the file can be split into small parts if needed.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Section 1: User status and transfer switch columns
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists account_status text not null default 'active';
alter table public.profiles
  add column if not exists transfers_enabled boolean not null default true;

alter table public.profiles
  drop constraint if exists profiles_account_status_check;
alter table public.profiles
  add constraint profiles_account_status_check
  check (account_status in ('active', 'frozen', 'suspended'));

create index if not exists profiles_account_status_idx
  on public.profiles (account_status);

-- Admins can read and update every profile. Customer policies from the
-- base schema still apply to non-admins.
drop policy if exists "profiles: admin read all" on public.profiles;
create policy "profiles: admin read all"
  on public.profiles
  for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));

drop policy if exists "profiles: admin update all" on public.profiles;
create policy "profiles: admin update all"
  on public.profiles
  for update to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));

-- ----------------------------------------------------------------------------
-- Section 2: Freeze, suspend or activate a user
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_user_status(
  p_user_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target public.profiles%rowtype;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_status is null
     or p_status not in ('active', 'frozen', 'suspended') then
    raise exception 'Choose active, frozen or suspended.';
  end if;
  if p_user_id = auth.uid() and p_status <> 'active' then
    raise exception 'You cannot freeze or suspend your own account.';
  end if;
  select * into target from public.profiles
  where id = p_user_id for update;
  if not found then
    raise exception 'User not found.';
  end if;
  update public.profiles
  set account_status = p_status, updated_at = now()
  where id = p_user_id;
  insert into public.notifications (user_id, title, body)
  values (
    p_user_id,
    case p_status
      when 'frozen' then 'Your account has been frozen'
      when 'suspended' then 'Your account has been suspended'
      else 'Your account is active again'
    end,
    case p_status
      when 'active'
        then 'Your Nova Bank account is active again. You can sign in and use your dashboard as normal.'
      else 'Please contact our customer support to resolve the issue on your account.'
    end
  );
  return jsonb_build_object(
    'user_id', p_user_id, 'account_status', p_status);
end;
$$;

revoke execute on function public.admin_set_user_status(uuid, text)
  from public, anon;
grant execute on function public.admin_set_user_status(uuid, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 3: Transfer on/off switch for a user
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_transfers_enabled(
  p_user_id uuid,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_enabled is null then
    raise exception 'Choose whether transfers are on or off.';
  end if;
  update public.profiles
  set transfers_enabled = p_enabled, updated_at = now()
  where id = p_user_id;
  if not found then
    raise exception 'User not found.';
  end if;
  insert into public.notifications (user_id, title, body)
  values (
    p_user_id,
    case when p_enabled then 'Transfers turned on'
         else 'Transfers turned off' end,
    case when p_enabled
      then 'Transfers are turned on for your account again.'
      else 'Transfers are turned off for your account. Please contact our customer support to resolve the issue on your account.'
    end
  );
  return jsonb_build_object(
    'user_id', p_user_id, 'transfers_enabled', p_enabled);
end;
$$;

revoke execute on function public.admin_set_transfers_enabled(uuid, boolean)
  from public, anon;
grant execute on function public.admin_set_transfers_enabled(uuid, boolean)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 4: Edit a user profile (full name and phone)
-- ----------------------------------------------------------------------------
create or replace function public.admin_update_user_profile(
  p_user_id uuid,
  p_full_name text,
  p_phone text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_name text := nullif(trim(coalesce(p_full_name, '')), '');
  clean_phone text := nullif(trim(coalesce(p_phone, '')), '');
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if clean_name is null or char_length(clean_name) > 120 then
    raise exception 'Enter the user full name.';
  end if;
  if clean_phone is not null and char_length(clean_phone) > 40 then
    raise exception 'Enter a valid phone number.';
  end if;
  update public.profiles
  set full_name = clean_name, phone = clean_phone, updated_at = now()
  where id = p_user_id;
  if not found then
    raise exception 'User not found.';
  end if;
  insert into public.notifications (user_id, title, body)
  values (
    p_user_id,
    'Your profile was updated',
    'An admin updated your profile details. Contact support if anything looks wrong.'
  );
  return jsonb_build_object(
    'user_id', p_user_id, 'full_name', clean_name, 'phone', clean_phone);
end;
$$;

revoke execute on function public.admin_update_user_profile(uuid, text, text)
  from public, anon;
grant execute on function public.admin_update_user_profile(uuid, text, text)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 5: Make or remove an admin
-- ----------------------------------------------------------------------------
create or replace function public.admin_set_user_role(
  p_user_id uuid,
  p_make_admin boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_make_admin is null then
    raise exception 'Choose whether this user is an admin.';
  end if;
  if p_user_id = auth.uid() and not p_make_admin then
    raise exception 'You cannot remove your own admin access.';
  end if;
  if not exists (select 1 from public.profiles where id = p_user_id) then
    raise exception 'User not found.';
  end if;
  if p_make_admin then
    insert into public.user_roles (user_id, role)
    values (p_user_id, 'admin')
    on conflict (user_id, role) do nothing;
  else
    delete from public.user_roles
    where user_id = p_user_id and role = 'admin';
  end if;
  insert into public.notifications (user_id, title, body)
  values (
    p_user_id,
    case when p_make_admin then 'Admin access granted'
         else 'Admin access removed' end,
    case when p_make_admin
      then 'You now have admin access to Nova Bank.'
      else 'Your Nova Bank admin access has been removed.'
    end
  );
  return jsonb_build_object(
    'user_id', p_user_id, 'is_admin', p_make_admin);
end;
$$;

revoke execute on function public.admin_set_user_role(uuid, boolean)
  from public, anon;
grant execute on function public.admin_set_user_role(uuid, boolean)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 6: Delete a user and all of their Nova Bank data
-- The Supabase Auth login record cannot be removed from the browser or
-- from this function. It stays in Supabase Auth, but with no profile,
-- accounts or data the app treats the person as having no account.
-- Delete the login record in Supabase Authentication if it must go too.
-- ----------------------------------------------------------------------------
create or replace function public.admin_delete_user(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  target_email text;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You cannot delete your own account.';
  end if;
  select email into target_email from public.profiles
  where id = p_user_id;
  if not found then
    raise exception 'User not found.';
  end if;
  if public.has_role(p_user_id, 'admin') then
    raise exception 'Remove this user admin access before deleting them.';
  end if;

  update public.deposit_requests
  set reviewed_by = null where reviewed_by = p_user_id;
  delete from public.deposit_requests where user_id = p_user_id;
  delete from public.wallet_transactions where user_id = p_user_id;
  delete from public.wallets where user_id = p_user_id;
  delete from public.transactions where user_id = p_user_id;
  delete from public.loan_payments where user_id = p_user_id;
  delete from public.loans where user_id = p_user_id;
  delete from public.dps_plans where user_id = p_user_id;
  delete from public.fdr_deposits where user_id = p_user_id;
  delete from public.cards where user_id = p_user_id;
  delete from public.payment_links where user_id = p_user_id;
  delete from public.business_accounts where user_id = p_user_id;
  delete from public.beneficiaries where user_id = p_user_id;
  delete from public.rewards where user_id = p_user_id;
  delete from public.support_tickets where user_id = p_user_id;
  delete from public.id_verifications where user_id = p_user_id;
  delete from public.notifications where user_id = p_user_id;
  delete from public.accounts where user_id = p_user_id;
  delete from public.user_roles where user_id = p_user_id;
  delete from public.profiles where id = p_user_id;

  return jsonb_build_object(
    'user_id', p_user_id, 'email', target_email, 'deleted', true);
end;
$$;

revoke execute on function public.admin_delete_user(uuid)
  from public, anon;
grant execute on function public.admin_delete_user(uuid)
  to authenticated;

-- ----------------------------------------------------------------------------
-- Section 7: Database enforcement for the transfer switch
-- The app checks the switch before every transfer and shows the failed
-- page. These triggers are a backstop for the transfer types that can
-- be identified exactly: account transfer out, wallet convert out,
-- wallet send and wallet external send. A USD other-bank send records
-- a withdrawal row, the same as withdraw and bill payment, so that one
-- path relies on the app check.
-- ----------------------------------------------------------------------------
create or replace function public.assert_transfers_enabled()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  enabled boolean;
begin
  if auth.uid() is null or auth.uid() <> new.user_id then
    return new;
  end if;
  select transfers_enabled into enabled
  from public.profiles where id = new.user_id;
  if enabled is false then
    raise exception 'TRANSFERS_DISABLED';
  end if;
  return new;
end;
$$;

drop trigger if exists transactions_transfers_enabled
  on public.transactions;
create trigger transactions_transfers_enabled
  before insert on public.transactions
  for each row
  when (new.type = 'transfer_out')
  execute function public.assert_transfers_enabled();

drop trigger if exists wallet_transactions_transfers_enabled
  on public.wallet_transactions;
create trigger wallet_transactions_transfers_enabled
  before insert on public.wallet_transactions
  for each row
  when (new.type in ('convert_out', 'external', 'send'))
  execute function public.assert_transfers_enabled();

revoke execute on function public.assert_transfers_enabled()
  from public, anon, authenticated;
-- ============================================================================
-- Nova Bank Phase 17: KYC restriction and DPS/FDR payment methods
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 15.
-- Safe to re-run. No DO blocks. Short sections for phone splitting.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Section 1: Site settings (admin bank details for plan payments)
-- ----------------------------------------------------------------------------
create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.site_settings enable row level security;
drop policy if exists "site_settings: public read" on public.site_settings;
create policy "site_settings: public read" on public.site_settings
  for select to anon, authenticated using (true);
drop policy if exists "site_settings: admin write" on public.site_settings;
create policy "site_settings: admin write" on public.site_settings
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin'))
  with check (public.has_role(auth.uid(), 'admin'));
grant select on public.site_settings to anon, authenticated;
grant insert, update, delete on public.site_settings to authenticated;
insert into public.site_settings (key, value)
values ('payment_bank_details',
  '{"bank_name":"","account_name":"","account_number":"","instructions":""}'::jsonb)
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- Section 2: Pending-payment plan statuses and payment requests
-- ----------------------------------------------------------------------------
alter table public.dps_plans drop constraint if exists dps_plans_status_check;
alter table public.dps_plans add constraint dps_plans_status_check
  check (status in ('pending_payment', 'active', 'completed', 'cancelled'));
alter table public.fdr_deposits drop constraint if exists fdr_deposits_status_check;
alter table public.fdr_deposits add constraint fdr_deposits_status_check
  check (status in ('pending_payment', 'active', 'closed'));
create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('dps', 'fdr')),
  plan_id uuid not null,
  method text not null check (method in ('bank', 'crypto')),
  crypto_code text,
  amount numeric(14, 2) not null check (amount > 0),
  reference text not null unique,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_requests_user_idx
  on public.payment_requests (user_id, created_at desc);
create index if not exists payment_requests_plan_idx
  on public.payment_requests (plan_id);
alter table public.payment_requests enable row level security;
drop policy if exists "payment_requests: read own or admin"
  on public.payment_requests;
create policy "payment_requests: read own or admin"
  on public.payment_requests for select to authenticated
  using (user_id = auth.uid() or public.has_role(auth.uid(), 'admin'));
grant select on public.payment_requests to authenticated;

-- ----------------------------------------------------------------------------
-- Section 3: KYC check helper
-- ----------------------------------------------------------------------------
create or replace function public.kyc_approved(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select status in ('approved', 'verified')
    from public.id_verifications
    where user_id = p_user_id
    order by created_at desc
    limit 1
  ), false);
$$;
revoke execute on function public.kyc_approved(uuid) from public, anon;
grant execute on function public.kyc_approved(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Section 4: Create a DPS/FDR plan awaiting external payment approval
-- ----------------------------------------------------------------------------
create or replace function public.create_plan_payment_request(
  p_kind text,
  p_account_id uuid,
  p_amount numeric,
  p_term_months int,
  p_interest_rate numeric,
  p_method text,
  p_crypto_code text default null,
  p_reference text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  acct public.accounts%rowtype;
  plan_id uuid;
  request_id uuid;
  ref text := nullif(trim(coalesce(p_reference, '')), '');
  bank_details jsonb;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.kyc_approved(auth.uid()) then
    raise exception 'KYC_REQUIRED: complete your ID verification first.';
  end if;
  if p_kind not in ('dps', 'fdr') then
    raise exception 'Unknown plan type.';
  end if;
  if p_method not in ('bank', 'crypto') then
    raise exception 'Choose a payment method.';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000 then
    raise exception 'Enter a valid amount up to $100,000.';
  end if;
  if p_term_months is null or p_term_months < 1 or p_term_months > 60 then
    raise exception 'Choose a valid term.';
  end if;
  if p_interest_rate is null or p_interest_rate < 0 or p_interest_rate > 1 then
    raise exception 'Invalid interest rate.';
  end if;
  select * into acct from public.accounts
  where id = p_account_id and user_id = auth.uid();
  if not found then
    raise exception 'Account not found.';
  end if;
  if acct.status <> 'active' then
    raise exception 'Your account is %.', acct.status;
  end if;
  if p_method = 'bank' then
    select value into bank_details from public.site_settings
    where key = 'payment_bank_details';
    if coalesce(trim(bank_details ->> 'account_number'), '') = '' then
      raise exception 'Bank transfer details are not set up yet. Contact support.';
    end if;
  else
    if not exists (
      select 1 from public.wallet_types
      where code = upper(trim(coalesce(p_crypto_code, '')))
        and kind = 'crypto' and is_active
        and coalesce(trim(deposit_address), '') <> ''
    ) then
      raise exception 'That crypto network is not available right now.';
    end if;
  end if;
  if ref is null then
    ref := 'NB-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  end if;
  if exists (select 1 from public.payment_requests where reference = ref) then
    raise exception 'That payment reference was already used. Please retry.';
  end if;
  if p_kind = 'dps' then
    insert into public.dps_plans
      (user_id, account_id, monthly_amount, tenure_months, interest_rate,
       installments_paid, accumulated, status, next_due_date)
    values
      (auth.uid(), acct.id, round(p_amount, 2), p_term_months,
       p_interest_rate, 0, 0, 'pending_payment', null)
    returning id into plan_id;
  else
    insert into public.fdr_deposits
      (user_id, account_id, principal, interest_rate, term_months,
       maturity_date, maturity_value, status, closed_at)
    values
      (auth.uid(), acct.id, round(p_amount, 2), p_interest_rate,
       p_term_months,
       (current_date + make_interval(months => p_term_months))::date,
       round(p_amount * (1 + p_interest_rate * p_term_months / 12), 2),
       'pending_payment', null)
    returning id into plan_id;
  end if;
  insert into public.payment_requests
    (user_id, kind, plan_id, method, crypto_code, amount, reference)
  values
    (auth.uid(), p_kind, plan_id, p_method,
     case when p_method = 'crypto'
       then upper(trim(p_crypto_code)) else null end,
     round(p_amount, 2), ref)
  returning id into request_id;
  insert into public.notifications (user_id, title, body)
  values (auth.uid(), 'Payment pending approval',
    'Your ' || upper(p_kind) || ' payment of $' ||
    to_char(p_amount, 'FM999999990.00') ||
    ' is pending approval. Reference ' || ref || '.');
  return jsonb_build_object(
    'request_id', request_id, 'plan_id', plan_id, 'kind', p_kind,
    'amount', round(p_amount, 2), 'reference', ref,
    'method', p_method, 'status', 'pending');
end;
$$;
revoke execute on function public.create_plan_payment_request(
  text, uuid, numeric, int, numeric, text, text, text) from public, anon;
grant execute on function public.create_plan_payment_request(
  text, uuid, numeric, int, numeric, text, text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- Section 5: Admin approves or rejects a plan payment
-- ----------------------------------------------------------------------------
create or replace function public.admin_review_plan_payment(
  p_request_id uuid,
  p_approve boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  req public.payment_requests%rowtype;
  dps public.dps_plans%rowtype;
  fdr public.fdr_deposits%rowtype;
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Only an admin can do that.';
  end if;
  if p_approve is null then
    raise exception 'Choose approve or reject.';
  end if;
  select * into req from public.payment_requests
  where id = p_request_id for update;
  if not found then
    raise exception 'Payment request not found.';
  end if;
  if req.status <> 'pending' then
    raise exception 'This payment has already been reviewed.';
  end if;
  if req.kind = 'dps' then
    select * into dps from public.dps_plans where id = req.plan_id for update;
    if not found or dps.status <> 'pending_payment' then
      raise exception 'This DPS plan is no longer awaiting payment.';
    end if;
    if p_approve then
      update public.dps_plans set
        status = 'active', installments_paid = 1,
        accumulated = monthly_amount,
        next_due_date = (current_date + interval '1 month')::date,
        updated_at = now()
      where id = dps.id;
    else
      update public.dps_plans set
        status = 'cancelled', next_due_date = null, updated_at = now()
      where id = dps.id;
    end if;
  else
    select * into fdr from public.fdr_deposits where id = req.plan_id for update;
    if not found or fdr.status <> 'pending_payment' then
      raise exception 'This fixed deposit is no longer awaiting payment.';
    end if;
    if p_approve then
      update public.fdr_deposits set
        status = 'active',
        maturity_date = (current_date +
          make_interval(months => term_months))::date,
        maturity_value = round(
          principal * (1 + interest_rate * term_months / 12), 2),
        updated_at = now()
      where id = fdr.id;
    else
      update public.fdr_deposits set
        status = 'closed', closed_at = now(), updated_at = now()
      where id = fdr.id;
    end if;
  end if;
  update public.payment_requests set
    status = case when p_approve then 'approved' else 'rejected' end,
    reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now()
  where id = req.id;
  insert into public.notifications (user_id, title, body)
  values (req.user_id,
    case when p_approve then 'Payment approved' else 'Payment rejected' end,
    case when p_approve
      then 'Your ' || upper(req.kind) ||
        ' payment was approved and your plan is now active.'
      else 'Your ' || upper(req.kind) ||
        ' payment could not be confirmed, so the plan was not activated. Contact support with reference ' ||
        req.reference || '.'
    end);
  return jsonb_build_object(
    'request_id', req.id, 'kind', req.kind,
    'status', case when p_approve then 'approved' else 'rejected' end,
    'reference', req.reference);
end;
$$;
revoke execute on function public.admin_review_plan_payment(uuid, boolean)
  from public, anon;
grant execute on function public.admin_review_plan_payment(uuid, boolean)
  to authenticated;
-- ============================================================================
-- Nova Bank Phase 18: Admin-set support email
-- Run once in the Nova Bank Supabase project SQL Editor, after Phase 17.
-- Safe to re-run. No DO blocks.
-- Seeds the support_email setting. The admin sets the actual address in
-- Admin, Pay, Payment and support settings. It is shown on the failed
-- transaction page, and Contact support opens the user's email app
-- addressed to it. Empty means customers use the in-app support page.
-- ============================================================================
insert into public.site_settings (key, value)
values ('support_email', '{"email":""}'::jsonb)
on conflict (key) do nothing;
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
