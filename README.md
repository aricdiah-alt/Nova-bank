# Nova Bank

A fully **simulated USD demo banking** web app: checking & savings accounts,
instant transfers, cards, loans, transaction history, notifications and an
admin panel. **No real money is held, moved or owed, and Nova Bank is not a
licensed bank.** Every balance is demo data in your own Supabase project.

Built with React + TypeScript + Vite + Tailwind CSS, React Router, Lucide
icons, and Supabase (Auth + Postgres with row-level security).

## What works in Phase 1

- Public landing page, sign-up / log-in / sign-out (Supabase Auth)
- Protected `/app` dashboard shell (sidebar on desktop, bottom nav on mobile)
  that redirects to `/login` when signed out
- Live dashboard reading your real demo accounts, balances, recent
  transactions and unread notifications from Supabase
- Placeholder pages for Accounts, Transfer, Cards, Loans, History, Settings,
  and an `/admin` shell that recognises the database `admin` role
- Complete database schema (`db/schema.sql`): profiles, roles, accounts,
  transactions, beneficiaries, cards, loans, loan payments, notifications;
  row-level security on every table; atomic transfer RPC; simulated
  deposit/withdrawal RPCs; automatic profile + checking account with a $10
  welcome bonus + savings account starting at $0 (4.10% APY) + virtual card
  + welcome notification
  on sign-up

Later phases add the transfer/accounts/history screens, cards and loans
screens, and the full admin panel — the database for all of them is already
in place.

## Setup

### 1. Create a new Supabase project

Go to [supabase.com](https://supabase.com) → **New project**, name it
`nova-bank`, and choose a strong database password. Keep this project
separate from any other app's database.

### 2. Run the database schema

In your new project: **SQL Editor → New query**, paste the entire contents of
[`db/schema.sql`](db/schema.sql), and click **Run**. It is safe to re-run.

### 3. Add your keys

In Supabase: **Settings → API**. Copy the **Project URL** and the
**publishable / anon key**. Then:

```bash
cp .env.example .env
```

Fill in `.env`:

```ini
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-anon-key
```

> The publishable key is safe in the browser. **Never** put the secret /
> service-role key in `.env`, frontend code, or this repository.

Optional: in Supabase **Authentication → Providers → Email**, you can turn
off "Confirm email" while developing so new demo accounts can log in
immediately.

### 4. Run the app

```bash
bun install
bun run dev
```

(or `npm install` / `npm run dev`). Open the printed local URL, sign up, and
your demo checking and savings accounts appear on the dashboard.

Production build:

```bash
bun run build
```

### 5. Make yourself admin

Sign up in the app first, then run this once in the Supabase SQL editor with
your email:

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users where email = 'you@example.com'
on conflict (user_id, role) do nothing;
```

Then visit `/admin`. Admin access is enforced in the database (row-level
security via the `has_role` function), not just hidden in the UI.

## Security notes

- Row-level security is enabled on every table; users can only read their own
  rows, admins can read all, and anonymous visitors can read nothing.
- Balances can only change through the `transfer_funds`, `simulate_deposit`
  and `simulate_withdrawal` database functions, which validate ownership,
  account status and funds, and write matching transaction rows atomically —
  the browser cannot edit a balance directly.
- Card numbers stored here are randomly generated demo numbers. Never store
  real card numbers this way.
