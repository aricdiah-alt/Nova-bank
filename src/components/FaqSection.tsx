import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, CircleHelp, Plus, X } from "lucide-react";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";
import type { Faq } from "../lib/types";

/**
 * Public "FAQ Questions" section.
 *
 * Questions and answers come from the faqs table, managed in the Admin
 * Dashboard and fetched fresh on every mount. Only active FAQs are
 * returned to visitors (enforced again by row-level security). Nothing
 * is hardcoded here: editing a question in admin is what the next
 * visitor sees.
 */

type LoadState = "loading" | "ready" | "unavailable";

export default function FaqSection() {
  const { user, loading: authLoading } = useAuth();
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supabase) {
        if (!cancelled) setState("unavailable");
        return;
      }
      const { data, error } = await supabase
        .from("faqs")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (cancelled) return;
      if (error) {
        setState("unavailable");
        return;
      }
      setFaqs((data as Faq[] | null) ?? []);
      setState("ready");
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  const contactTo = user
    ? "/app/support"
    : `/login?next=${encodeURIComponent("/app/support")}`;

  return (
    <section
      id="faq"
      className="scroll-mt-20 bg-white py-12 sm:py-16 lg:py-20 dark:bg-slate-950"
    >
      <div className="mx-auto w-full max-w-4xl px-4 sm:px-5 lg:px-8">
        <div className="text-center">
          <span className="inline-flex items-center gap-2 rounded-full bg-orange-50 px-3.5 py-1.5 text-[11px] font-extrabold tracking-widest text-orange-600 uppercase sm:text-xs dark:bg-orange-950 dark:text-orange-300">
            <CircleHelp className="h-3.5 w-3.5 shrink-0" />
            FAQ Questions
          </span>
          <h2 className="mt-4 text-[1.65rem] leading-tight font-extrabold tracking-tight text-balance text-slate-900 sm:text-4xl dark:text-slate-100">
            Explore Your Questions.
          </h2>
        </div>

        <div className="relative mt-8 overflow-hidden rounded-[2rem] bg-orange-500 px-6 py-8 shadow-lg shadow-orange-500/25 sm:mt-10 sm:px-10 sm:py-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full border-[28px] border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 right-32 h-48 w-48 rounded-full border-[22px] border-white/10"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 -left-20 h-40 w-40 -translate-y-1/2 rounded-full bg-white/10"
          />
          <div className="relative flex flex-col items-start gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <h3 className="text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Still have questions?
              </h3>
              <p className="mt-2 max-w-md leading-relaxed text-orange-50">
                Send yours over any time and our support team will get back
                to you.
              </p>
            </div>
            <Link
              to={contactTo}
              aria-disabled={authLoading || undefined}
              className={`inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-base font-extrabold text-slate-900 shadow-lg transition hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-white active:scale-[0.99] ${
                authLoading ? "pointer-events-none opacity-60" : ""
              }`}
            >
              Contact Us
              <ArrowUpRight className="h-5 w-5 shrink-0" />
            </Link>
          </div>
        </div>

        <div className="mt-6 space-y-3 sm:mt-8 sm:space-y-4">
          {state === "loading" ? (
            <div aria-busy="true" aria-label="Loading questions" className="space-y-3 sm:space-y-4">
              {[0, 1, 2, 3].map((index) => (
                <div
                  key={index}
                  className="animate-pulse rounded-2xl border border-slate-200 bg-white px-5 py-5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-9 w-9 shrink-0 rounded-full bg-slate-200 dark:bg-slate-800" />
                  </div>
                </div>
              ))}
            </div>
          ) : state === "unavailable" ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-5 py-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="font-bold text-slate-900 dark:text-slate-100">
                Questions are being set up
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                Our FAQ section is on its way. In the meantime, the Contact
                Us button above takes you straight to our support team.
              </p>
            </div>
          ) : faqs.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white px-5 py-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="font-bold text-slate-900 dark:text-slate-100">
                No questions yet
              </p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                Check back soon, or use the Contact Us button above to ask
                our support team directly.
              </p>
            </div>
          ) : (
            faqs.map((faq) => {
              const open = openId === faq.id;
              return (
                <div
                  key={faq.id}
                  className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900"
                >
                  <h3>
                    <button
                      type="button"
                      id={`faq-button-${faq.id}`}
                      aria-expanded={open}
                      aria-controls={`faq-panel-${faq.id}`}
                      onClick={() => setOpenId(open ? null : faq.id)}
                      className="flex min-h-14 w-full items-center justify-between gap-4 px-5 py-4 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-orange-400 sm:px-6"
                    >
                      <span className="min-w-0">
                        <span className="block font-bold text-slate-900 dark:text-slate-100">
                          {faq.question}
                        </span>
                        {faq.category ? (
                          <span className="mt-0.5 block text-xs font-semibold tracking-wide text-slate-400 uppercase dark:text-slate-500">
                            {faq.category}
                          </span>
                        ) : null}
                      </span>
                      <span
                        aria-hidden="true"
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                          open
                            ? "bg-orange-500 text-white"
                            : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        }`}
                      >
                        {open ? (
                          <X className="h-4.5 w-4.5" strokeWidth={2.5} />
                        ) : (
                          <Plus className="h-4.5 w-4.5" strokeWidth={2.5} />
                        )}
                      </span>
                    </button>
                  </h3>
                  <div
                    id={`faq-panel-${faq.id}`}
                    role="region"
                    aria-labelledby={`faq-button-${faq.id}`}
                    className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${
                      open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
                    }`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <p className="px-5 pb-5 leading-relaxed text-slate-600 sm:px-6 dark:text-slate-300">
                        {faq.answer}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
