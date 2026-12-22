-- ============================================================================
-- Nova Bank Phase 12: Multi-currency wallets (Euro, Pounds, Crypto)
-- Run once in the Nova Bank Supabase project SQL Editor. Safe to re-run.
-- No DO blocks (the SQL editor in this project rejects them).
--
-- The USD wallet stays exactly as it is: the existing checking and savings
-- accounts. This phase adds three extra wallets per customer, EUR, GBP and
-- BTC (crypto), each with its own balance and wallet reference.
--
-- Security: customers can only READ their own wallets and wallet activity.
-- Balances never change from the browser directly. Every add and send goes
-- through the security-definer functions below, which check the signed-in
-- user, validate the amount and funds, and update both sides plus the
-- activity records in one database transaction. Admins can read all rows.
-- ============================================================================

-- ----------------------------------------------------------------------------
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
