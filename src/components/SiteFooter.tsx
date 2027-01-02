import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  ArrowUp,
  Facebook,
  Instagram,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Send,
  Youtube,
} from "lucide-react";
import Logo from "./Logo";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

/**
 * Nova Bank website footer.
 *
 * CONTACT DETAILS TO COMPLETE: Nova Bank does not yet have public
 * contact details or social accounts in the codebase, so nothing is
 * invented here. When John provides them, fill in FOOTER_CONTACT below:
 * set email, phone and telegram to the real values and the Need Help
 * items will link to them directly. Until then each item opens the
 * in-app Support page (login first if signed out). Likewise, set the
 * social URLs to activate the social icon links; while a URL is null
 * the icon renders muted and non-clickable.
 */
const FOOTER_CONTACT: {
  email: string | null;
  phone: string | null;
  telegram: string | null;
  socials: {
    facebook: string | null;
    instagram: string | null;
    youtube: string | null;
    discord: string | null;
  };
} = {
  email: null,
  phone: null,
  telegram: null,
  socials: {
    facebook: null,
    instagram: null,
    youtube: null,
    discord: null,
  },
};

type SubscribeState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "done"; message: string }
  | { kind: "error"; message: string };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SiteFooter() {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [subscribe, setSubscribe] = useState<SubscribeState>({ kind: "idle" });
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    function onScroll() {
      setShowBackToTop(window.scrollY > 600);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const supportTo = user
    ? "/app/support"
    : `/login?next=${encodeURIComponent("/app/support")}`;
  const businessTo = user
    ? "/app/business-account"
    : `/login?next=${encodeURIComponent("/app/business-account")}`;

  async function handleSubscribe(event: FormEvent) {
    event.preventDefault();
    const value = email.trim().toLowerCase();
    if (!EMAIL_PATTERN.test(value)) {
      setSubscribe({
        kind: "error",
        message: "Please enter a valid email address.",
      });
      return;
    }
    if (!supabase) {
      setSubscribe({
        kind: "error",
        message: "Newsletter signup is being set up, please try again soon.",
      });
      return;
    }
    setSubscribe({ kind: "sending" });
    const { error } = await supabase
      .from("newsletter_subscribers")
      .insert({ email: value });
    if (!error) {
      setEmail("");
      setSubscribe({
        kind: "done",
        message: "You are subscribed. Welcome to Nova Bank updates.",
      });
      return;
    }
    if (error.code === "23505") {
      setEmail("");
      setSubscribe({
        kind: "done",
        message: "You are already subscribed with this email address.",
      });
      return;
    }
    if (
      error.code === "42P01" ||
      error.code === "PGRST205" ||
      error.message.toLowerCase().includes("newsletter_subscribers")
    ) {
      setSubscribe({
        kind: "error",
        message: "Newsletter signup is being set up, please try again soon.",
      });
      return;
    }
    setSubscribe({
      kind: "error",
      message: "We could not subscribe you just now. Please try again.",
    });
  }

  const baseNav: { label: string; to: string }[] = [
    { label: "Account Login", to: "/login" },
    { label: "Blog", to: "/blog" },
    { label: "Contact", to: supportTo },
    { label: "Privacy", to: "/privacy" },
    { label: "FAQ", to: "/#faq" },
  ];
  const importantLinks: { label: string; to: string }[] = [
    { label: "Terms and Conditions", to: "/terms" },
    { label: "About", to: "/about" },
    { label: "Business", to: businessTo },
  ];

  const helpItems = [
    {
      icon: Mail,
      label: FOOTER_CONTACT.email ?? "Message customer support",
      href: FOOTER_CONTACT.email
        ? `mailto:${FOOTER_CONTACT.email}`
        : null,
      to: supportTo,
    },
    {
      icon: Phone,
      label: FOOTER_CONTACT.phone ?? "Request help from Support",
      href: FOOTER_CONTACT.phone
        ? `tel:${FOOTER_CONTACT.phone.replace(/\s+/g, "")}`
        : null,
      to: supportTo,
    },
    {
      icon: Send,
      label: FOOTER_CONTACT.telegram
        ? "Telegram support"
        : "Chat with customer support",
      href: FOOTER_CONTACT.telegram,
      to: supportTo,
    },
  ];

  const socials = [
    { label: "Facebook", icon: Facebook, url: FOOTER_CONTACT.socials.facebook },
    {
      label: "Instagram",
      icon: Instagram,
      url: FOOTER_CONTACT.socials.instagram,
    },
    { label: "YouTube", icon: Youtube, url: FOOTER_CONTACT.socials.youtube },
    {
      label: "Discord",
      icon: MessageCircle,
      url: FOOTER_CONTACT.socials.discord,
    },
  ];

  const linkClass =
    "inline-flex min-h-11 items-center text-sm text-slate-500 transition hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 dark:text-slate-400 dark:hover:text-orange-400";

  return (
    <footer className="border-t border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-5 sm:py-16 lg:px-8">
        {/* Newsletter */}
        <div className="mx-auto max-w-2xl text-center">
          <div className="flex justify-center">
            <Logo />
          </div>
          <h2 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-white">
            Stay in the loop
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-500 sm:text-base dark:text-slate-400">
            Get Nova Bank news, new features and plan updates in your inbox.
            No spam, just the good stuff.
          </p>
          <form
            onSubmit={(event) => void handleSubscribe(event)}
            className="mt-6"
            noValidate
          >
            <label htmlFor="footer-newsletter-email" className="sr-only">
              Email address
            </label>
            <div className="relative">
              <input
                id="footer-newsletter-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter your email"
                className="h-14 w-full rounded-full border border-slate-200 bg-white pr-16 pl-5 text-base text-slate-900 shadow-sm transition outline-none placeholder:text-slate-400 focus:border-orange-400 focus:ring-4 focus:ring-orange-500/15 dark:border-slate-700 dark:bg-slate-900 dark:text-white dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={subscribe.kind === "sending"}
                aria-label="Subscribe to Nova Bank updates"
                className="absolute top-1/2 right-2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-orange-500 text-white shadow-md shadow-orange-500/30 transition hover:bg-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {subscribe.kind === "sending" ? (
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                ) : (
                  <ArrowRight className="h-5 w-5" aria-hidden />
                )}
              </button>
            </div>
            {subscribe.kind === "done" && (
              <p
                role="status"
                className="mt-3 text-sm font-medium text-emerald-600 dark:text-emerald-400"
              >
                {subscribe.message}
              </p>
            )}
            {subscribe.kind === "error" && (
              <p
                role="alert"
                className="mt-3 text-sm font-medium text-orange-600 dark:text-orange-400"
              >
                {subscribe.message}
              </p>
            )}
          </form>
        </div>

        {/* Navigation columns */}
        <nav
          aria-label="Footer"
          className="mx-auto mt-12 grid max-w-3xl grid-cols-1 gap-10 sm:grid-cols-2 sm:gap-8"
        >
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Base Navigation
            </h3>
            <ul className="mt-3">
              {baseNav.map((item) =>
                item.to === "/#faq" ? (
                  <li key={item.label}>
                    <a href="/#faq" className={linkClass}>
                      {item.label}
                    </a>
                  </li>
                ) : (
                  <li key={item.label}>
                    <Link to={item.to} className={linkClass}>
                      {item.label}
                    </Link>
                  </li>
                ),
              )}
            </ul>
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              Important Links
            </h3>
            <ul className="mt-3">
              {importantLinks.map((item) => (
                <li key={item.label}>
                  <Link to={item.to} className={linkClass}>
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        {/* Need Help */}
        <div className="mx-auto mt-10 max-w-3xl">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Need Help?
          </h3>
          <ul className="mt-3 space-y-1">
            {helpItems.map((item) => {
              const Icon = item.icon;
              const content = (
                <>
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-100 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400">
                    <Icon className="h-4 w-4" aria-hidden />
                  </span>
                  <span>{item.label}</span>
                </>
              );
              const itemClass =
                "inline-flex min-h-11 items-center gap-3 text-sm text-slate-500 transition hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 dark:text-slate-400 dark:hover:text-orange-400";
              return (
                <li key={item.label}>
                  {item.href ? (
                    <a
                      href={item.href}
                      {...(item.href.startsWith("http")
                        ? { target: "_blank", rel: "noreferrer" }
                        : {})}
                      className={itemClass}
                    >
                      {content}
                    </a>
                  ) : (
                    <Link to={item.to} className={itemClass}>
                      {content}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>

        {/* Copyright and socials */}
        <div className="mt-12 border-t border-slate-200 pt-8 text-center dark:border-slate-800">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
            Copyright © Nova Bank {new Date().getFullYear()}. All rights reserved.
          </p>
          <p className="mx-auto mt-2 max-w-xl text-xs leading-relaxed text-slate-400 dark:text-slate-500">
            Nova Bank is a digital banking demonstration platform. Balances
            are simulated and no real funds are held or moved.
          </p>
          <div className="mt-5 flex items-center justify-center gap-3">
            {socials.map((social) => {
              const Icon = social.icon;
              const circleClass =
                "flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400";
              return social.url ? (
                <a
                  key={social.label}
                  href={social.url}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Nova Bank on ${social.label}`}
                  className={`${circleClass} transition hover:border-orange-300 hover:text-orange-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 dark:hover:text-orange-400`}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                </a>
              ) : (
                <span
                  key={social.label}
                  role="img"
                  aria-label={`Nova Bank on ${social.label}, coming soon`}
                  title={`${social.label} coming soon`}
                  className={`${circleClass} opacity-60`}
                >
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
              );
            })}
          </div>
        </div>
      </div>

      {/* Back to top */}
      <button
        type="button"
        aria-label="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        className={`fixed right-4 bottom-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg ring-1 ring-slate-200 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 sm:right-6 sm:bottom-6 dark:bg-slate-900 dark:text-white dark:ring-slate-700 ${
          showBackToTop
            ? "translate-y-0 opacity-100"
            : "pointer-events-none translate-y-3 opacity-0"
        }`}
      >
        <ArrowUp className="h-5 w-5" aria-hidden />
      </button>
    </footer>
  );
}
