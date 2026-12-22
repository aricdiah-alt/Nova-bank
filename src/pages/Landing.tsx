import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowRight,
  BadgePercent,
  CreditCard,
  Landmark,
  PiggyBank,
  ShieldCheck,
  TrendingUp,
  Wallet,
} from "lucide-react";
import LoanCalculator from "../components/LoanCalculator";
import OurPlans from "../components/OurPlans";
import FaqSection from "../components/FaqSection";
import SiteFooter from "../components/SiteFooter";
import Logo from "../components/Logo";
import HeroSlides from "../components/HeroSlides";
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

const USER_AVATARS = [
  {
    src: "https://randomuser.me/api/portraits/women/44.jpg",
    alt: "Nova Bank user",
  },
  {
    src: "https://randomuser.me/api/portraits/men/32.jpg",
    alt: "Nova Bank user",
  },
  {
    src: "https://randomuser.me/api/portraits/women/68.jpg",
    alt: "Nova Bank user",
  },
  {
    src: "https://randomuser.me/api/portraits/men/75.jpg",
    alt: "Nova Bank user",
  },
];

const TOOLS = [
  { number: "01", title: "Invoices", badge: "bg-orange-500" },
  { number: "02", title: "Subscriptions", badge: "bg-green-500" },
  { number: "03", title: "Payment links", badge: "bg-amber-500" },
  { number: "04", title: "Multi-currency", badge: "bg-green-600" },
  { number: "05", title: "Reminders", badge: "bg-orange-500" },
  { number: "06", title: "Payouts", badge: "bg-orange-500" },
];

/* Payment gateways shown in the logo carousel. Providers with a logo
   on the Simple Icons CDN (each URL verified) use that image; the
   rest render a styled text wordmark in brand colours so no card is
   ever broken or empty. */
const GATEWAYS: {
  name: string;
  logo?: string;
  wordmark?: { text: string; className: string };
}[] = [
  { name: "Stripe", logo: "https://cdn.simpleicons.org/stripe" },
  {
    name: "Mollie",
    wordmark: { text: "mollie", className: "text-2xl font-extrabold lowercase tracking-tight text-neutral-900" },
  },
  {
    name: "Perfect Money",
    wordmark: { text: "Perfect Money", className: "text-lg font-extrabold tracking-tight text-red-600" },
  },
  { name: "Coinbase", logo: "https://cdn.simpleicons.org/coinbase" },
  { name: "PayPal", logo: "https://cdn.simpleicons.org/paypal" },
  {
    name: "Flutterwave",
    wordmark: { text: "Flutterwave", className: "text-lg font-extrabold tracking-tight text-orange-500" },
  },
  {
    name: "Paystack",
    wordmark: { text: "paystack", className: "text-xl font-extrabold lowercase tracking-tight text-sky-500" },
  },
  { name: "USDT", logo: "https://cdn.simpleicons.org/tether" },
  {
    name: "Bybit Pay",
    wordmark: { text: "Bybit Pay", className: "text-xl font-extrabold tracking-tight text-neutral-900" },
  },
  { name: "Binance", logo: "https://cdn.simpleicons.org/binance" },
  { name: "Visa", logo: "https://cdn.simpleicons.org/visa" },
  { name: "Mastercard", logo: "https://cdn.simpleicons.org/mastercard" },
  { name: "Apple Pay", logo: "https://cdn.simpleicons.org/applepay" },
  { name: "Google Pay", logo: "https://cdn.simpleicons.org/googlepay" },
  { name: "Wise", logo: "https://cdn.simpleicons.org/wise" },
  { name: "Revolut", logo: "https://cdn.simpleicons.org/revolut" },
];

function GatewayCard({
  name,
  logo,
  wordmark,
}: (typeof GATEWAYS)[number]) {
  const [logoFailed, setLogoFailed] = useState(false);
  return (
    <div className="mr-4 flex h-24 w-[min(40vw,10rem)] shrink-0 items-center justify-center rounded-2xl border border-slate-200 bg-white px-4 shadow-sm sm:mr-5 sm:h-28 sm:w-48 sm:px-5 dark:border-slate-700 dark:bg-white">
      {logo && !logoFailed ? (
        <img
          src={logo}
          alt={`${name} logo`}
          title={name}
          loading="lazy"
          onError={() => setLogoFailed(true)}
          className="max-h-10 w-auto max-w-[85%] object-contain sm:max-h-12"
        />
      ) : (
        <span
          className={
            wordmark?.className ??
            "text-lg font-extrabold tracking-tight text-slate-800"
          }
        >
          {wordmark?.text ?? name}
        </span>
      )}
    </div>
  );
}

/* Shared CTA styles so every create-account button looks and behaves the same. */
/* On the gradient hero, a solid white button gives the strongest contrast. */
const primaryCta =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-white dark:bg-slate-900 px-7 py-3.5 text-base font-extrabold whitespace-nowrap text-violet-700 dark:text-violet-300 shadow-xl shadow-violet-900/30 ring-1 ring-white/60 transition hover:bg-violet-50 dark:hover:bg-violet-950 hover:shadow-2xl focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.99] sm:w-auto";
const primaryCtaOnLight =
  "nova-gradient inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-8 py-4 text-base font-bold text-white shadow-xl shadow-violet-600/30 transition hover:opacity-95 hover:shadow-2xl hover:shadow-violet-600/40 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-violet-600 active:scale-[0.99] sm:w-auto";

export default function Landing() {
  // Footer FAQ link points to /#faq; scroll to the section once mounted
  // (the preloader overlays the first paint, so allow a short delay).
  useEffect(() => {
    if (window.location.hash !== "#faq") return;
    const timer = window.setTimeout(() => {
      document
        .getElementById("faq")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 300);
    return () => window.clearTimeout(timer);
  }, []);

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

      {/* Animated product slides, right below the hero */}
      <HeroSlides />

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

      {/* Total users and features */}
      <section className="mx-auto w-full max-w-4xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8 lg:py-24">
        <div className="rounded-[2rem] border border-slate-200 bg-white p-5 shadow-xl shadow-slate-900/5 sm:p-8 dark:border-slate-800 dark:bg-slate-900 dark:shadow-black/30">
          {/* User statistics row */}
          <div className="flex items-center gap-4 sm:gap-5">
            <div className="flex shrink-0 -space-x-3 sm:-space-x-3.5">
              {USER_AVATARS.map(({ src, alt }) => (
                <img
                  key={src}
                  src={src}
                  alt={alt}
                  loading="lazy"
                  className="h-12 w-12 rounded-full border-[3px] border-white bg-slate-200 object-cover shadow-sm sm:h-14 sm:w-14 dark:border-slate-900 dark:bg-slate-700"
                />
              ))}
            </div>
            <div className="min-w-0">
              <p className="text-4xl leading-none font-extrabold tracking-tight text-slate-900 sm:text-5xl dark:text-white">
                20k+
              </p>
              <p className="mt-1.5 text-sm font-medium text-slate-500 sm:text-base dark:text-slate-400">
                Total Users
              </p>
            </div>
          </div>

          {/* Feature cards on a light-pink panel */}
          <div className="mt-6 rounded-[1.5rem] bg-pink-50 p-4 sm:mt-8 sm:p-6 dark:bg-rose-950/50">
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              {TOOLS.map(({ number, title, badge }) => {
                const isPayouts = number === "06";
                return (
                  <Link
                    key={number}
                    to="/signup"
                    className={`flex min-h-32 flex-col items-center justify-center rounded-2xl px-3 py-6 text-center shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-violet-600 sm:min-h-36 sm:px-4 sm:py-7 ${
                      isPayouts
                        ? "bg-neutral-900 text-white shadow-neutral-900/20 hover:shadow-lg dark:bg-black"
                        : "bg-white text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                    }`}
                  >
                    <span
                      className={`inline-flex items-center justify-center rounded-full px-3 py-1 text-sm font-extrabold tracking-wide text-white ${badge}`}
                    >
                      {number}
                    </span>
                    <span className="mt-3 text-base font-bold break-words sm:text-lg">
                      {title}
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Payment gateways logo carousel */}
      <section className="bg-white py-12 sm:py-16 lg:py-20 dark:bg-slate-950">
        <h2 className="px-4 text-center text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl dark:text-slate-100">
          Our Payment Gateways
        </h2>
        <div className="nova-gateway mx-auto mt-8 w-full max-w-6xl sm:mt-10">
          <div className="nova-gateway-viewport overflow-hidden py-2">
            <div className="nova-gateway-track flex w-max">
              {GATEWAYS.map((gateway) => (
                <GatewayCard key={gateway.name} {...gateway} />
              ))}
              {/* Second copy makes the right-to-left loop seamless. */}
              <div aria-hidden="true" className="flex">
                {GATEWAYS.map((gateway) => (
                  <GatewayCard key={`copy-${gateway.name}`} {...gateway} />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Bank loan calculator: rates come from admin-managed loan plans */}
      <LoanCalculator />

      {/* Our Plans: DPS, FDR and Loan products from the admin dashboard */}
      <OurPlans />

      {/* FAQ Questions: admin-managed questions from the database */}
      <FaqSection />

      <SiteFooter />
    </div>
  );
}
