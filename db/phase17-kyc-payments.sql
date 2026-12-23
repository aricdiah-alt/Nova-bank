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
