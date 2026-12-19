-- ============================================================================
-- Nova Bank Phase 5: welcome bonus change.
-- New sign-ups now receive a $10 welcome bonus in checking only.
-- Savings starts at $0. Existing users and balances are not touched;
-- this only replaces the sign-up trigger function for future sign-ups.
-- Safe to re-run. No DO blocks.
-- ============================================================================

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
