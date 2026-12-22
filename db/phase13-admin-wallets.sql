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
                  case when wtype.decimals > 2 then 5 else 100000 end);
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
                  case when wtype.decimals > 2 then 5 else 100000 end);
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
