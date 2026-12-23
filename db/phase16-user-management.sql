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
