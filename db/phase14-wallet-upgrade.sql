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
