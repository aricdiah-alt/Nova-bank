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
