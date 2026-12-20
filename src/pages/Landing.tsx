import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  BadgePercent,
  BellRing,
  CreditCard,
  Globe,
  Landmark,
  Link2,
  PiggyBank,
  ReceiptText,
  Repeat,
  Send,
  ShieldCheck,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import Logo from "../components/Logo";
import { HERO_BG_DATA_URI } from "../assets/hero-bg";

const FEATURES = [
  {
    icon: Wallet,
    title: "Checking & savings",
    text: "Open a USD checking account for everyday spending and a savings account that earns interest, both created the moment you sign up.",
    chip: "bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300",
  },
  {
    icon: ArrowLeftRight,
    title: "Instant transfers",
    text: "Send dollars to any Nova Bank account number in seconds, save beneficiaries, and track every movement in your history.",
    chip: "bg-teal-100 dark:bg-teal-900 text-teal-700 dark:text-teal-300",
  },
  {
    icon: CreditCard,
    title: "Cards you control",
    text: "Virtual and physical-style cards with freeze/unfreeze, spending limits and instant detail reveal, all from your dashboard.",
    chip: "bg-fuchsia-100 dark:bg-fuchsia-900 text-fuchsia-700 dark:text-fuchsia-300",
  },
  {
    icon: Landmark,
    title: "Loans, clearly priced",
    text: "Apply in minutes, see the full repayment schedule up front, and repay straight from your checking account.",
    chip: "bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300",
  },
  {
    icon: PiggyBank,
    title: "Grow your balance",
    text: "Savings interest, goal-friendly account separation and a clear view of where every dollar sits.",
    chip: "bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300",
  },
  {
    icon: ShieldCheck,
    title: "Private by design",
    text: "Row-level security in the database means your accounts and transactions are visible only to you, never to other users.",
    chip: "bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300",
  },
];

const TOOLS = [
  {
    number: "01",
    icon: ReceiptText,
    title: "Invoices",
    text: "Create a payment request in seconds and share it with anyone, so getting paid feels effortless.",
    chip: "bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300",
  },
  {
    number: "02",
    icon: Repeat,
    title: "Subscriptions",
    text: "Set up recurring savings plans like DPS and build your balance automatically, month after month.",
    chip: "bg-teal-100 dark:bg-teal-900 text-teal-700 dark:text-teal-300",
  },
  {
    number: "03",
    icon: Link2,
    title: "Payment links",
    text: "Share one simple link and receive dollars straight into your Nova Bank account.",
    chip: "bg-fuchsia-100 dark:bg-fuchsia-900 text-fuchsia-700 dark:text-fuchsia-300",
  },
  {
    number: "04",
    icon: Globe,
    title: "Multi-currency",
    text: "Use built-in FX tools to convert between currencies and see live rates before you move money.",
    chip: "bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-300",
  },
  {
    number: "05",
    icon: BellRing,
    title: "Reminders",
    text: "Get notified about payments, due dates and account activity, so nothing important slips past you.",
    chip: "bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300",
  },
  {
    number: "06",
    icon: Send,
    title: "Payouts",
    text: "Pay many people at once with bulk payments, perfect for teams, family and business.",
    chip: "bg-emerald-100 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300",
  },
];

/* Counts up to 20 when the stat panel scrolls into view.
   Shows the final value immediately if reduced motion is preferred. */
function useCountUp(target: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [value, setValue] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return;
    }
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();
        const start = performance.now();
        const duration = 1400;
        const tick = (now: number) => {
          const progress = Math.min((now - start) / duration, 1);
          const eased = 1 - Math.pow(1 - progress, 3);
          setValue(Math.round(eased * target));
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [target]);

  return { ref, value };
}

/* Shared CTA styles so every create-account button looks and behaves the same. */
/* On the gradient hero, a solid white button gives the strongest contrast. */
const primaryCta =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white dark:bg-slate-900 px-7 py-3.5 text-base font-extrabold whitespace-nowrap text-violet-700 dark:text-violet-300 shadow-xl shadow-violet-900/30 ring-1 ring-white/60 transition hover:bg-violet-50 dark:hover:bg-violet-950 hover:shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.99] sm:w-auto";
const primaryCtaOnLight =
  "nova-gradient inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold text-white shadow-xl shadow-violet-600/30 transition hover:opacity-95 hover:shadow-2xl hover:shadow-violet-600/40 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-violet-600 active:scale-[0.99] sm:w-auto";

export default function Landing() {
  const { ref: statRef, value: userCount } = useCountUp(20);

  return (
    <div className="min-h-screen overflow-x-clip bg-white dark:bg-slate-950">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-5 sm:py-5 lg:px-8">
        <div className="min-w-0 shrink">
          <Logo />
        </div>
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <Link
            to="/login"
            className="inline-flex min-h-11 items-center rounded-full px-3 py-2 text-sm font-semibold whitespace-nowrap text-slate-700 dark:text-slate-300 transition hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 sm:px-4"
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

      {/* Hero: animated photo background with motion-graphic accents.
          All copy and CTAs are unchanged and sit above the layers. */}
      <section className="relative overflow-hidden bg-[#0a1030]">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <img
            src={HERO_BG_DATA_URI}
            alt=""
            fetchPriority="high"
            className="nova-hero-bg absolute inset-0 h-full w-full object-cover object-[72%_center] lg:object-center"
          />
          {/* Readability gradients: deep navy where the headline sits,
              opening up toward the couple on the right. */}
          <div className="absolute inset-0 bg-[linear-gradient(100deg,rgba(8,12,44,0.94)_0%,rgba(23,16,74,0.82)_42%,rgba(13,80,90,0.28)_78%,rgba(10,16,48,0.18)_100%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(8,12,44,0.35)_0%,transparent_32%,transparent_72%,rgba(8,12,44,0.45)_100%)]" />
          <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white/85 to-transparent dark:from-slate-950/90" />
          {/* Soft pulsing glows */}
          <div className="nova-hero-glow absolute -top-24 right-[18%] h-72 w-72 rounded-full bg-teal-400/35 blur-3xl" />
          <div
            className="nova-hero-glow absolute -bottom-28 left-[30%] h-80 w-80 rounded-full bg-amber-300/25 blur-3xl"
            style={{ animationDelay: "2.2s" }}
          />
          {/* Periodic diagonal light shine sweep */}
          <div className="nova-hero-shine absolute inset-y-[-10%] left-0 w-1/3" />
          {/* Rising chart that draws itself above the phone area */}
          <svg
            viewBox="0 0 420 220"
            className="absolute top-[7%] right-[-6%] block w-[min(240px,58vw)] opacity-75 drop-shadow-[0_0_14px_rgba(45,212,191,0.55)] sm:top-[6%] sm:right-[3%] sm:w-[min(430px,46vw)] sm:opacity-95 lg:top-[9%] lg:right-[5%]"
            fill="none"
          >
            <defs>
              <linearGradient id="nova-hero-chart-stroke" x1="0" y1="1" x2="1" y2="0">
                <stop offset="0%" stopColor="#2dd4bf" />
                <stop offset="60%" stopColor="#7dd3fc" />
                <stop offset="100%" stopColor="#fbbf24" />
              </linearGradient>
              <linearGradient id="nova-hero-chart-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#2dd4bf" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#2dd4bf" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M10 192 C70 178 96 150 140 156 C184 162 228 112 274 96 C320 80 368 44 410 24 L410 220 L10 220 Z"
              fill="url(#nova-hero-chart-fill)"
            />
            <path
              className="nova-hero-chart-line"
              d="M10 192 C70 178 96 150 140 156 C184 162 228 112 274 96 C320 80 368 44 410 24"
              stroke="url(#nova-hero-chart-stroke)"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle className="nova-hero-chart-dot" r="6" fill="#fbbf24">
              <animateMotion
                dur="5.5s"
                repeatCount="indefinite"
                path="M10 192 C70 178 96 150 140 156 C184 162 228 112 274 96 C320 80 368 44 410 24"
              />
            </circle>
          </svg>
          {/* Floating glass UI chips: two are visible on mobile too,
              tucked into the top-right and bottom-right corners so they
              never cover the headline, CTAs or the couple's faces. */}
          <div className="nova-hero-chip absolute top-4 right-4 flex items-center gap-1.5 rounded-2xl border border-white/25 bg-white/12 px-2.5 py-2 text-xs font-bold text-white shadow-xl backdrop-blur-md sm:top-[15%] sm:right-[4%] sm:gap-2 sm:px-3.5 sm:py-2.5 sm:text-sm lg:right-[7%]">
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-teal-500/85 sm:h-8 sm:w-8 sm:rounded-xl">
              <TrendingUp className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
            </span>
            Savings +4.10%
          </div>
          <div
            className="nova-hero-chip absolute bottom-[13%] left-[44%] hidden items-center gap-2 rounded-2xl border border-white/25 bg-white/12 px-3.5 py-2.5 text-sm font-bold text-white shadow-xl backdrop-blur-md xl:flex"
            style={{ animationDelay: "1.4s" }}
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-600/85">
              <ArrowLeftRight className="h-4.5 w-4.5" />
            </span>
            Transfer sent
          </div>
          <div
            className="nova-hero-chip absolute right-4 bottom-3 flex items-center gap-1.5 rounded-2xl border border-white/25 bg-white/12 px-2.5 py-2 text-xs font-bold text-white shadow-xl backdrop-blur-md sm:gap-2 sm:px-3.5 sm:py-2.5 sm:text-sm lg:top-[42%] lg:right-[2%] lg:bottom-auto"
            style={{ animationDelay: "2.6s" }}
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-amber-500/85 sm:h-8 sm:w-8 sm:rounded-xl">
              <CreditCard className="h-3.5 w-3.5 sm:h-4.5 sm:w-4.5" />
            </span>
            Card active
          </div>
        </div>
        <div className="relative z-10 mx-auto grid w-full max-w-6xl items-center gap-10 px-4 py-12 sm:px-5 sm:py-16 lg:min-h-[640px] lg:grid-cols-2 lg:gap-12 lg:px-8 lg:py-24">
          <div className="min-w-0 text-white">
            <span className="inline-flex max-w-full items-center gap-2 rounded-full border border-white/25 bg-white/12 px-3.5 py-1.5 shadow-lg backdrop-blur-md text-[11px] font-bold tracking-wide uppercase sm:text-xs">
              <Landmark className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">USD banking, beautifully simple</span>
            </span>
            <h1 className="mt-5 text-[2rem] leading-[1.08] font-extrabold tracking-tight text-balance [text-shadow:0_2px_24px_rgba(4,8,32,0.55)] sm:mt-6 sm:text-5xl lg:text-6xl">
              Banking that feels like the future, in dollars.
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-white/90 [text-shadow:0_1px_16px_rgba(4,8,32,0.6)] sm:mt-5 sm:text-lg">
              Checking, savings, cards, loans and instant transfers in one
              colourful dashboard. Open your account in minutes and manage
              your dollars with confidence.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:mt-8 sm:flex-row sm:flex-wrap sm:items-center">
              <Link to="/signup" className={primaryCta}>
                Create free account
                <ArrowRight className="h-5 w-5 shrink-0" />
              </Link>
              <Link
                to="/login"
                className="inline-flex min-h-12 w-full items-center justify-center rounded-full border border-white/45 bg-white/8 px-7 py-3.5 text-base font-bold whitespace-nowrap text-white shadow-lg backdrop-blur-md transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.99] sm:w-auto"
              >
                I already have an account
              </Link>
            </div>
            <p className="mt-5 text-sm leading-relaxed text-white/70">
              New accounts start with a $10 welcome bonus in checking.
            </p>
          </div>

          {/* Balance card */}
          <div className="relative mx-auto w-full min-w-0 max-w-md lg:mx-0 lg:justify-self-end">
            <div className="rounded-[1.75rem] bg-white/95 dark:bg-slate-900/92 p-5 shadow-2xl ring-1 ring-white/50 backdrop-blur-xl sm:rounded-[2rem] sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  Total balance
                </p>
                <span className="shrink-0 rounded-full bg-teal-50 dark:bg-teal-950 px-2.5 py-1 text-xs font-bold text-teal-700 dark:text-teal-300">
                  USD
                </span>
              </div>
              <p className="mt-2 text-4xl font-extrabold tracking-tight break-all text-slate-900 dark:text-slate-100 sm:text-5xl">
                $10.00
              </p>
              <div className="mt-5 space-y-3 sm:mt-6">
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-violet-50 dark:bg-violet-950 px-3.5 py-3.5 sm:px-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white">
                      <Wallet className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        Checking
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">•• 4821</p>
                    </div>
                  </div>
                  <p className="shrink-0 font-extrabold whitespace-nowrap text-slate-900 dark:text-slate-100">
                    $10.00
                  </p>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-2xl bg-teal-50 dark:bg-teal-950 px-3.5 py-3.5 sm:px-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-600 text-white">
                      <PiggyBank className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        Savings
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        •• 9034 · 4.10% APY
                      </p>
                    </div>
                  </div>
                  <p className="shrink-0 font-extrabold whitespace-nowrap text-slate-900 dark:text-slate-100">
                    $0.00
                  </p>
                </div>
              </div>
              <p className="mt-5 text-center text-xs leading-relaxed text-slate-400 dark:text-slate-500">
                Your new account starts with a $10 welcome bonus, exactly like this.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Features */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8 lg:py-24">
        <h2 className="text-center text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 dark:text-slate-100 sm:text-4xl">
          Everything a modern bank should do,{" "}
          <span className="nova-gradient-text">in one app</span>
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-center leading-relaxed text-slate-600 dark:text-slate-300">
          Nova Bank brings your USD accounts, cards and loans together.
          Explore the complete experience in one place.
        </p>
        <div className="mt-10 grid grid-cols-1 gap-4 sm:mt-12 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {FEATURES.map(({ icon: Icon, title, text, chip }) => (
            <article
              key={title}
              className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-xl hover:shadow-violet-600/10 sm:p-7"
            >
              <span
                className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl ${chip}`}
              >
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-slate-100">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {text}
              </p>
            </article>
          ))}
        </div>
      </section>

      {/* Account types */}
      <section className="bg-slate-50 dark:bg-slate-800">
        <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8 lg:py-24">
          <h2 className="text-center text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 dark:text-slate-100 sm:text-4xl">
            Two accounts, ready on day one
          </h2>
          <div className="mt-10 grid grid-cols-1 gap-5 sm:mt-12 sm:gap-6 md:grid-cols-2">
            <div className="nova-gradient min-w-0 rounded-[1.75rem] p-6 text-white shadow-xl shadow-violet-600/25 sm:rounded-[2rem] sm:p-8">
              <Wallet className="h-10 w-10" />
              <h3 className="mt-4 text-2xl font-extrabold">Nova Checking</h3>
              <p className="mt-2 leading-relaxed text-white/85">
                Your everyday USD account for transfers, card spending and loan
                repayments. Starts with a $10 welcome bonus.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm leading-relaxed font-medium">
                <li>• Instant transfers to any Nova account</li>
                <li>• Linked debit card controls</li>
                <li>• No monthly account fees</li>
              </ul>
            </div>
            <div className="min-w-0 rounded-[1.75rem] border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:rounded-[2rem] sm:p-8">
              <PiggyBank className="h-10 w-10 text-teal-600 dark:text-teal-300" />
              <h3 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
                Nova Savings
              </h3>
              <p className="mt-2 leading-relaxed text-slate-600 dark:text-slate-300">
                Park your dollars and watch them grow at 4.10% APY.
                Starts at $0, ready for your first deposit.
              </p>
              <ul className="mt-6 space-y-2.5 text-sm leading-relaxed font-medium text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <BadgePercent className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-300" />
                  <span>
                    4.10% annual percentage yield
                  </span>
                </li>
                <li>• Move money to checking any time</li>
                <li>• Separate from everyday spending</li>
              </ul>
            </div>
          </div>

          <div className="mt-10 flex justify-center sm:mt-14">
            <Link to="/signup" className={primaryCtaOnLight}>
              Open your account
              <ArrowRight className="h-5 w-5 shrink-0" />
            </Link>
          </div>
        </div>
      </section>

      {/* Tools and community */}
      <section className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8 lg:py-24">
        <h2 className="text-center text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 dark:text-slate-100 sm:text-4xl">
          Tools that help you{" "}
          <span className="nova-gradient-text">get paid and stay organised</span>
        </h2>
        <p className="mx-auto mt-4 max-w-2xl text-center leading-relaxed text-slate-600 dark:text-slate-300">
          From invoices to payouts, Nova Bank gives you simple tools for
          everyday money, all inside one dashboard.
        </p>

        {/* Total users stat panel */}
        <div
          ref={statRef}
          className="relative mt-10 overflow-hidden rounded-[1.75rem] bg-[#13294b] p-6 shadow-xl shadow-violet-900/20 sm:mt-12 sm:rounded-[2rem] sm:p-8 lg:p-10"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,rgba(19,41,75,0)_0%,rgba(109,40,217,0.45)_55%,rgba(13,148,136,0.5)_100%)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 right-[12%] h-56 w-56 rounded-full bg-amber-300/20 blur-3xl"
          />
          <div className="relative flex flex-col items-center gap-5 text-center sm:flex-row sm:gap-8 sm:text-left">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-400/90 text-[#13294b] shadow-lg">
              <Users className="h-7 w-7" />
            </span>
            <div className="min-w-0">
              <p className="text-5xl font-extrabold tracking-tight text-white sm:text-6xl">
                {userCount}k<span className="text-amber-300">+</span>
              </p>
              <p className="mt-1 text-sm font-bold tracking-wide text-white/85 uppercase">
                Total Users
              </p>
            </div>
            <p className="max-w-md leading-relaxed text-white/80 sm:ml-auto">
              Join a growing community banking in dollars with Nova Bank,
              with a $10 welcome bonus waiting in checking when you sign up.
            </p>
          </div>
        </div>

        {/* Numbered tool cards */}
        <div className="mt-5 grid grid-cols-1 gap-4 sm:mt-6 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
          {TOOLS.map(({ number, icon: Icon, title, text, chip }) => (
            <Link
              key={number}
              to="/signup"
              className="group relative min-w-0 overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm transition hover:-translate-y-1 hover:border-violet-300 dark:hover:border-violet-700 hover:shadow-xl hover:shadow-violet-600/10 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-violet-600 sm:p-7"
            >
              <span
                aria-hidden="true"
                className="absolute top-4 right-5 text-4xl font-extrabold tracking-tight text-slate-100 transition group-hover:text-violet-100 dark:text-slate-800 dark:group-hover:text-violet-900"
              >
                {number}
              </span>
              <span
                className={`relative inline-flex h-12 w-12 items-center justify-center rounded-2xl ${chip}`}
              >
                <Icon className="h-6 w-6" />
              </span>
              <h3 className="relative mt-5 flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                {title}
                <ArrowRight className="h-4 w-4 shrink-0 text-violet-600 opacity-0 transition group-hover:translate-x-0.5 group-hover:opacity-100 dark:text-violet-300" />
              </h3>
              <p className="relative mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                {text}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <footer className="bg-[#13294b]">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center gap-4 px-4 py-10 text-center sm:px-5 lg:px-8">
          <Logo />
          <p className="text-sm font-semibold text-white">© Nova Bank 2026</p>
          <p className="max-w-xl text-xs leading-relaxed text-slate-300/80">
            Nova Bank is a digital banking demonstration platform. Balances
            are simulated and no real funds are held or moved.
          </p>
        </div>
      </footer>
    </div>
  );
}
