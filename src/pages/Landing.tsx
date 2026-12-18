import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  BadgePercent,
  CreditCard,
  Landmark,
  PiggyBank,
  ShieldCheck,
  Wallet,
  Zap,
} from "lucide-react";
import Logo from "../components/Logo";

const FEATURES = [
  {
    icon: Wallet,
    title: "Checking & savings",
    text: "Open a USD checking account for everyday spending and a savings account that earns interest — both created the moment you sign up.",
    chip: "bg-violet-100 text-violet-700",
  },
  {
    icon: ArrowLeftRight,
    title: "Instant transfers",
    text: "Send simulated dollars to any Nova Bank account number in seconds, save beneficiaries, and track every movement in your history.",
    chip: "bg-teal-100 text-teal-700",
  },
  {
    icon: CreditCard,
    title: "Cards you control",
    text: "Virtual and physical-style cards with freeze/unfreeze, spending limits and instant detail reveal — all from your dashboard.",
    chip: "bg-fuchsia-100 text-fuchsia-700",
  },
  {
    icon: Landmark,
    title: "Loans, clearly priced",
    text: "Apply in minutes, see the full repayment schedule up front, and repay straight from your checking account.",
    chip: "bg-indigo-100 text-indigo-700",
  },
  {
    icon: PiggyBank,
    title: "Grow your balance",
    text: "Savings interest, goal-friendly account separation and a clear view of where every simulated dollar sits.",
    chip: "bg-emerald-100 text-emerald-700",
  },
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Row-level security in the database means your accounts and transactions are visible only to you — never to other users.",
    chip: "bg-sky-100 text-sky-700",
  },
];

/* Shared CTA styles so every create-account button looks and behaves the same. */
/* On the gradient hero, a solid white button gives the strongest contrast. */
const primaryCta =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white px-7 py-3.5 text-base font-extrabold whitespace-nowrap text-violet-700 shadow-xl shadow-violet-900/30 ring-1 ring-white/60 transition hover:bg-violet-50 hover:shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.99] sm:w-auto";
const primaryCtaOnLight =
  "nova-gradient inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold text-white shadow-xl shadow-violet-600/30 transition hover:opacity-95 hover:shadow-2xl hover:shadow-violet-600/40 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-violet-600 active:scale-[0.99] sm:w-auto";

export default function Landing() {
  return (
    <div className="min-h-screen overflow-x-clip bg-white">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-5 sm:py-5 lg:px-8">
        <div className="min-w-0 shrink">
          <Logo />
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-semibold whitespace-nowrap text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 sm:px-4"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="nova-gradient inline-flex min-h-11 items-center justify-center rounded-full px-4 py-2.5 text-sm font-bold whitespace-nowrap text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 active:scale-[0.99] sm:px-5"
          >
            Open<span className="hidden min-[430px]:inline">&nbsp;an</span>
            &nbsp;account
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="nova-gradient absolute inset-0" />
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-teal-300/20 blur-3xl" />
        <div className="relative mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-12 sm:px-5 sm:py-16 lg:grid-cols-2 lg:gap-12 lg:px-8 lg:py-24">
          <div className="min-w-0 text-white">
            <span className="inline-flex max-w-full items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-[11px] font-bold tracking-wide uppercase sm:text-xs">
              <Zap className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">Simulated USD banking demo</span>
            </span>
            <h1 className="mt-5 text-[2rem] leading-[1.08] font-extrabold tracking-tight text-balance sm:mt-6 sm:text-5xl lg:text-6xl">
              Banking that feels like the future, in dollars.
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/85 sm:mt-5 sm:text-lg">
              Checking, savings, cards, loans and instant transfers in one
              colourful dashboard. Sign up and start with demo money in your
              account — no real funds, ever.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center">
              <Link to="/signup" className={primaryCta}>
                Create free demo account
                <ArrowRight className="h-5 w-5 shrink-0" />
              </Link>
              <Link
                to="/login"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/40 px-7 py-3.5 text-base font-bold whitespace-nowrap text-white transition hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.99] sm:w-auto"
              >
                I already have an account
              </Link>
            </div>
            <p className="mt-5 text-sm leading-relaxed text-white/70">
              New accounts start with $2,500 in checking and $1,000 in savings
              (simulated).
            </p>
          </div>

          {/* Demo balance card */}
          <div className="relative mx-auto w-full min-w-0 max-w-md lg:mx-0 lg:justify-self-end">
            <div className="rounded-[1.75rem] bg-white p-5 shadow-2xl sm:rounded-[2rem] sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-500">
                  Total balance
                </p>
                <span className="shrink-0 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700">
                  USD
                </span>
              </div>
              <p className="mt-2 text-4xl font-extrabold tracking-tight break-all text-slate-900 sm:text-5xl">
                $3,500.00
              </p>
              <div className="mt-5 space-y-3 sm:mt-6">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-violet-50 px-3.5 py-3.5 sm:px-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
                      <Wallet className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        Checking
                      </p>
                      <p className="truncate text-xs text-slate-500">•• 4821</p>
                    </div>
                  </div>
                  <p className="shrink-0 font-extrabold whitespace-nowrap text-slate-900">
                    $2,500.00
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-teal-50 px-3.5 py-3.5 sm:px-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
                      <PiggyBank className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900">
                        Savings
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        •• 9034 · 4.10% APY
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 font-extrabold whitespace-nowrap text-slate-900">
                    $1,000.00
                  </p>
                </div>
              </div>
              <p className="mt-5 text-center text-xs leading-relaxed text-slate-400">
                Example balances — your demo account starts exactly like this.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8 lg:py-24">
        <h2 className="text-center text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl">
          Everything a modern bank should do,{" "}
          <span className="nova-gradient-text">in one app</span>
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-center leading-relaxed text-slate-600">
          Nova Bank is a full-featured demo of a USD digital bank. Explore the
          complete experience with simulated money.
        </p>
        <div className="mt-10 grid grid-cols-1 gap-4 sm:mt-12 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text, chip }) => (
            <article
              key={title}
              className="min-w-0 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-violet-600/10 sm:p-7"
            >
              <span
                className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${chip}`}
              >
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-lg font-bold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                {text}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Account types */}
      <section className="bg-slate-50">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8 lg:py-24">
          <h2 className="text-center text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl">
            Two accounts, ready on day one
          </h2>
          <div className="mt-10 grid grid-cols-1 gap-5 sm:mt-12 sm:gap-6 md:grid-cols-2">
            <div className="nova-gradient min-w-0 rounded-[1.75rem] p-6 text-white shadow-xl shadow-violet-600/25 sm:rounded-[2rem] sm:p-8">
              <Wallet className="h-10 w-10" />
              <h3 className="mt-4 text-2xl font-extrabold">Nova Checking</h3>
              <p className="mt-2 leading-relaxed text-white/85">
                Your everyday USD account for transfers, card spending and loan
                repayments. Starts with a $2,500 simulated balance.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm leading-relaxed font-medium">
                <li>• Instant transfers to any Nova account</li>
                <li>• Linked debit card controls</li>
                <li>• No monthly demo fees</li>
              </ul>
            </div>
            <div className="min-w-0 rounded-[1.75rem] border border-teal-200 bg-white p-6 shadow-sm sm:rounded-[2rem] sm:p-8">
              <PiggyBank className="h-10 w-10 text-teal-600" />
              <h3 className="mt-4 text-2xl font-extrabold text-slate-900">
                Nova Savings
              </h3>
              <p className="mt-2 leading-relaxed text-slate-600">
                Park simulated dollars and watch them grow at 4.10% APY.
                Starts with a $1,000 simulated balance.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm leading-relaxed font-medium text-slate-700">
                <li className="flex items-start gap-2">
                  <BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-teal-600" />
                  <span>
                    4.10% annual percentage yield (demo rate)
                  </span>
                </li>
                <li>• Move money to checking any time</li>
                <li>• Separate from everyday spending</li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex justify-center sm:mt-14">
            <Link to="/signup" className={primaryCtaOnLight}>
              Open your demo account
              <ArrowRight className="h-5 w-5 shrink-0" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-4 py-10 text-center sm:px-5 lg:px-8">
          <Logo />
          <p className="max-w-xl text-sm leading-relaxed text-slate-500">
            Nova Bank is a demonstration product. All balances, cards, loans
            and transfers are simulated in USD — no real money is held, moved
            or owed, and Nova Bank is not a licensed bank.
          </p>
        </div>
      </footer>
    </div>
  );
}
