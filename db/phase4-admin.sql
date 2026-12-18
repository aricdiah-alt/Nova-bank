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
