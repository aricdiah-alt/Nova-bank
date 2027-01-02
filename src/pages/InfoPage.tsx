import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import Logo from "../components/Logo";

/**
 * Simple public information pages linked from the website footer:
 * Blog, Privacy, Terms and Conditions, and About. Content is plain
 * language and honest about Nova Bank being a demonstration platform
 * with simulated balances. No legal entity, licence, fee or policy
 * claims are made.
 */

export type InfoPageKind = "blog" | "privacy" | "terms" | "about";

interface Section {
  heading: string;
  body: string[];
}

interface PageContent {
  title: string;
  intro: string;
  sections: Section[];
  cards?: { title: string; text: string }[];
}

const CONTENT: Record<InfoPageKind, PageContent> = {
  blog: {
    title: "Blog",
    intro:
      "News and updates from Nova Bank: new features, new plans and tips for getting more from your account.",
    sections: [],
    cards: [
      {
        title: "Our Plans are here: DPS, FDR and Loan",
        text: "Browse savings and loan plans on the home page, compare rates and durations, and subscribe in a few taps. Plan rates are managed by the Nova Bank team, so what you see on the card is what your plan uses.",
      },
      {
        title: "Try the Bank Loan Calculator",
        text: "Pick a loan plan, enter an amount, and see the interest, total payable and monthly repayment update instantly. It is the fastest way to plan a loan before you apply.",
      },
      {
        title: "Get paid with payment links",
        text: "Create a payment link for any amount and share it anywhere. When someone opens it, they can create an account or log in and land right back on your link to complete the payment.",
      },
      {
        title: "Rewards and referrals",
        text: "Earn reward points as you use your account and redeem them into checking at 100 points to $1. Share your referral link and you both earn bonus points when a friend joins.",
      },
    ],
  },
  privacy: {
    title: "Privacy",
    intro:
      "A plain-language summary of how Nova Bank handles your information inside this platform.",
    sections: [
      {
        heading: "What we store",
        body: [
          "When you create an account we store your name, email address and the account activity you create in the app, such as wallets, transactions, cards, plans, support tickets and settings. If you subscribe to the newsletter, we store the email address you provide.",
        ],
      },
      {
        heading: "How it is used",
        body: [
          "Your information is used to run your Nova Bank account, show your balances and history, process the actions you take in the app, answer support tickets, and send product updates if you subscribed. Account data is protected by row-level security, so customers can only access their own records.",
        ],
      },
      {
        heading: "Simulated balances",
        body: [
          "Nova Bank is a digital banking demonstration platform. Balances and transactions are simulated and no real funds are held or moved, so no real payment or banking data is processed.",
        ],
      },
      {
        heading: "Your choices",
        body: [
          "You can update your profile and preferences in Settings at any time. To ask about your information, contact customer support from the Support page in your dashboard.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms and Conditions",
    intro:
      "The basic terms for using Nova Bank, written in plain language.",
    sections: [
      {
        heading: "The platform",
        body: [
          "Nova Bank is a digital banking demonstration platform. Balances and transactions are simulated and no real funds are held, moved, deposited or withdrawn. Features such as wallets, cards, savings plans, loans, rewards and payment links operate inside the platform only.",
        ],
      },
      {
        heading: "Your account",
        body: [
          "You are responsible for keeping your login details safe and for activity under your account. New accounts receive a $10 welcome bonus in checking; savings starts at $0. Plan rates, durations and limits are shown on each plan before you subscribe and may be updated by the Nova Bank team for new subscriptions.",
        ],
      },
      {
        heading: "Fair use",
        body: [
          "Do not use Nova Bank to mislead others, for example by presenting simulated balances or payment links as real money. Accounts used to deceive others may be restricted or closed.",
        ],
      },
      {
        heading: "Changes",
        body: [
          "Features and these terms may change as the platform develops. Continued use of Nova Bank after a change means you accept the updated terms. Questions can be sent through the Support page in your dashboard.",
        ],
      },
    ],
  },
  about: {
    title: "About Nova Bank",
    intro:
      "Nova Bank is a modern USD banking experience with checking and savings wallets, cards, transfers, savings plans, loans, rewards and more, all in one dashboard.",
    sections: [
      {
        heading: "What you can do",
        body: [
          "Open checking and savings wallets in minutes, send instant transfers, pay bills, share payment links, grow savings with DPS and FDR plans, estimate and apply for loans, convert currencies with built-in FX tools, and earn reward points as you go.",
        ],
      },
      {
        heading: "Built for everyday money",
        body: [
          "Everything is designed mobile first, with a clean dashboard, dark mode, statements, portfolio views and notifications so you always know where your money stands.",
        ],
      },
      {
        heading: "Good to know",
        body: [
          "Nova Bank is a digital banking demonstration platform. Balances are simulated and no real funds are held or moved.",
        ],
      },
    ],
  },
};

export default function InfoPage({ kind }: { kind: InfoPageKind }) {
  const page = CONTENT[kind];
  return (
    <div className="min-h-screen bg-white dark:bg-slate-950">
      <header className="border-b border-slate-200 dark:border-slate-800">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-4 sm:px-5 lg:px-8">
          <Logo />
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-sm font-semibold text-slate-600 transition hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 dark:text-slate-300 dark:hover:text-orange-400"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to home
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-5 sm:py-14 lg:px-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl dark:text-white">
          {page.title}
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-500 dark:text-slate-400">
          {page.intro}
        </p>

        {page.cards && (
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {page.cards.map((card) => (
              <article
                key={card.title}
                className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"
              >
                <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                  {card.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                  {card.text}
                </p>
              </article>
            ))}
          </div>
        )}

        {page.sections.map((section) => (
          <section key={section.heading} className="mt-8">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              {section.heading}
            </h2>
            {section.body.map((paragraph) => (
              <p
                key={paragraph.slice(0, 32)}
                className="mt-2 max-w-2xl text-base leading-relaxed text-slate-500 dark:text-slate-400"
              >
                {paragraph}
              </p>
            ))}
          </section>
        ))}

        <p className="mt-12 border-t border-slate-200 pt-6 text-xs leading-relaxed text-slate-400 dark:border-slate-800 dark:text-slate-500">
          Copyright © Nova Bank {new Date().getFullYear()}. All rights reserved. Nova Bank is a
          digital banking demonstration platform. Balances are simulated and
          no real funds are held or moved.
        </p>
      </main>
    </div>
  );
}
