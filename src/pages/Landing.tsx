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

export default function Landing() {
  return (
    <div className="min-h-screen bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 lg:px-8">
        <Logo />
        <div className="flex items-center gap-2 sm:gap-3">
          <Link
            to="/login"
            className="rounded-full px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            Log in
          </Link>
          <Link
            to="/signup"
            className="nova-gradient rounded-full px-5 py-2.5 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95"
          >
            Open an account
          </Link>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="nova-gradient absolute inset-0" />
        <div className="absolute -top-24 -right-24 h-72 w-72 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-32 -left-16 h-80 w-80 rounded-full bg-teal-300/20 blur-3xl" />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 py-16 lg:grid-cols-2 lg:px-8 lg:py-24">
          <div className="text-white">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3.5 py-1.5 text-xs font-bold tracking-wide uppercase">
              <Zap className="h-3.5 w-3.5" /> Simulated USD banking demo
            </span>
            <h1 className="mt-6 text-4xl leading-[1.05] font-extrabold tracking-tight sm:text-5xl lg:text-6xl">
              Banking that feels like the future, in dollars.
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-white/85">
              Checking, savings, cards, loans and instant transfers in one
              colourful dashboard. Sign up and start with demo money in your
              account — no real funds, ever.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 font-bold text-violet-700 shadow-xl transition hover:scale-[1.02]"
              >
                Create free demo account <ArrowRight className="h-5 w-5" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center rounded-full border border-white/40 px-7 py-3.5 font-bold text-white transition hover:bg-white/10"
              >
                I already have an account
              </Link>
            </div>
            <p className="mt-5 text-sm text-white/70">
              New accounts start with $2,500 in checking and $1,000 in savings
              (simulated).
            </p>
          </div>

          {/* Demo balance card */}
          <div className="relative mx-auto w-full max-w-md">
            <div className="rounded-[2rem] bg-white p-7 shadow-2xl">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-500">
                  Total balance
                </p>
                <span className="rounded-full bg-teal-50 px-2.5 py-1 text-xs font-bold text-teal-700">
                  USD
                </span>
              </div>
              <p className="mt-2 text-5xl font-extrabold tracking-tight text-slate-900">
                $3,500.00
              </p>
              <div className="mt-6 space-y-3">
                <div className="flex items-center justify-between rounded-2xl bg-violet-50 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white">
                      <Wallet className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900">Checking</p>
                      <p className="text-xs text-slate-500">•• 4821</p>
                    </div>
                  </div>
                  <p className="font-extrabold text-slate-900">$2,500.00</p>
                </div>
                <div className="flex items-center justify-between rounded-2xl bg-teal-50 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white">
                      <PiggyBank className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900">Savings</p>
                      <p className="text-xs text-slate-500">•• 9034 · 4.10% APY</p>
                    </div>
                  </div>
                  <p className="font-extrabold text-slate-900">$1,000.00</p>
                </div>
              </div>
              <p className="mt-5 text-center text-xs text-slate-400">
                Example balances — your demo account starts exactly like this.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto max-w-6xl px-5 py-16 lg:px-8 lg:py-24">
        <h2 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
          Everything a modern bank should do,{" "}
          <span className="nova-gradient-text">in one app</span>
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-center text-slate-600">
          Nova Bank is a full-featured demo of a USD digital bank. Explore the
          complete experience with simulated money.
        </p>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text, chip }) => (
            <article
              key={title}
              className="rounded-3xl border border-slate-200 bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-violet-600/10"
            >
              <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${chip}`}>
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-lg font-bold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* Account types */}
      <section className="bg-slate-50">
        <div className="mx-auto max-w-6xl px-5 py-16 lg:px-8 lg:py-24">
          <h2 className="text-center text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            Two accounts, ready on day one
          </h2>
          <div className="mt-12 grid gap-6 md:grid-cols-2">
            <div className="nova-gradient rounded-[2rem] p-8 text-white shadow-xl shadow-violet-600/25">
              <Wallet className="h-10 w-10" />
              <h3 className="mt-4 text-2xl font-extrabold">Nova Checking</h3>
              <p className="mt-2 leading-relaxed text-white/85">
                Your everyday USD account for transfers, card spending and loan
                repayments. Starts with a $2,500 simulated balance.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm font-medium">
                <li>• Instant transfers to any Nova account</li>
                <li>• Linked debit card controls</li>
                <li>• No monthly demo fees</li>
              </ul>
            </div>
            <div className="rounded-[2rem] border border-teal-200 bg-white p-8 shadow-sm">
              <PiggyBank className="h-10 w-10 text-teal-600" />
              <h3 className="mt-4 text-2xl font-extrabold text-slate-900">
                Nova Savings
              </h3>
              <p className="mt-2 leading-relaxed text-slate-600">
                Park simulated dollars and watch them grow at 4.10% APY.
                Starts with a $1,000 simulated balance.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm font-medium text-slate-700">
                <li className="flex items-center gap-2">
                  <BadgePercent className="h-4 w-4 text-teal-600" /> 4.10% annual
                  percentage yield (demo rate)
                </li>
                <li>• Move money to checking any time</li>
                <li>• Separate from everyday spending</li>
              </ul>
            </div>
          </div>

          <div className="mt-14 text-center">
            <Link
              to="/signup"
              className="nova-gradient inline-flex items-center gap-2 rounded-full px-8 py-4 font-bold text-white shadow-xl shadow-violet-600/30 transition hover:opacity-95"
            >
              Open your demo account <ArrowRight className="h-5 w-5" />
            </Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 px-5 py-10 text-center lg:px-8">
          <Logo />
          <p className="max-w-xl text-sm text-slate-500">
            Nova Bank is a demonstration product. All balances, cards, loans
            and transfers are simulated in USD — no real money is held, moved
            or owed, and Nova Bank is not a licensed bank.
          </p>
        </div>
      </footer>
    </div>
  );
}
