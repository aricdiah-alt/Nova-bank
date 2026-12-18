-- ============================================================================
-- Nova Bank Phase 3: loan approval, disbursement and repayment RPCs.
-- Run this once in the Supabase SQL Editor. Safe to re-run.
-- No DO blocks. Money moves only inside these security-definer functions.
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
