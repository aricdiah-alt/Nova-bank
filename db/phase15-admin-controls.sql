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
