import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ChevronDown, LifeBuoy, Loader2, Send } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatTxDateTime } from "../lib/banking";
import {
  ErrorBanner,
  LoadingCard,
  PageHeader,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "../components/banking";
import { dbErrorMessage } from "./SettingsIndex";

interface SupportTicket {
  id: string;
  user_id: string;
  subject: string;
  category: string;
  message: string;
  status: string;
  created_at: string;
  updated_at: string;
}

const CATEGORIES = ["Account", "Transfer", "Card", "Loan", "Technical", "Other"];

const FAQS: { question: string; answer: string }[] = [
  {
    question: "How do transfers work?",
    answer:
      "Go to Transfer, choose the account you want to send from, and enter the recipient account number and amount. Transfers between Nova Bank accounts arrive straight away, and you will see the payment in your transaction history with your new balance.",
  },
  {
    question: "How do I add funds to my account?",
    answer:
      "Open Add funds from your dashboard or accounts page and choose the account to top up. Enter the amount and confirm. The money appears in your balance right away and shows in your history as a deposit.",
  },
  {
    question: "How do loans work?",
    answer:
      "You can apply for a loan from the Loans page. Loans are charged at 12% APR, and once approved the money is paid into your checking account. You can repay in instalments or settle the full balance early from the same page.",
  },
  {
    question: "How do I freeze my card?",
    answer:
      "Open Cards, find the card you want to pause, and tap Freeze. A frozen card cannot be used for payments until you unfreeze it, which you can do at any time from the same screen. Freezing is a good first step if you think your card details have been shared.",
  },
  {
    question: "What is the welcome bonus?",
    answer:
      "New customers receive a $10 welcome bonus in their checking account when they sign up. It is yours to spend or save, and it appears in your transaction history as soon as your account is created.",
  },
  {
    question: "How do I keep my account secure?",
    answer:
      "Use a strong, unique password, set a transaction PIN in Security settings, and never share your password, PIN or one time codes with anyone. Nova Bank will never ask for them. If anything looks wrong, freeze your card and contact support below.",
  },
];

function statusBadgeClass(status: string): string {
  const lower = status.toLowerCase();
  if (lower === "resolved" || lower === "closed" || lower === "answered") {
    return "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300";
  }
  if (lower === "pending" || lower === "in progress") {
    return "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300";
  }
  return "bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300";
}

export default function Support() {
  const { user } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("support_tickets")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (err) throw err;
      setTickets((data as SupportTicket[] | null) ?? []);
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || submitting) return;
    if (subject.trim().length < 3) {
      setError("Give your request a short subject.");
      return;
    }
    if (message.trim().length < 10) {
      setError("Tell us a little more in your message so we can help.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("support_tickets")
        .insert({
          user_id: user.id,
          subject: subject.trim(),
          category,
          message: message.trim(),
          status: "open",
        })
        .select("*")
        .single();
      if (err) throw err;
      setTickets((prev) => [data as SupportTicket, ...prev]);
      setSubject("");
      setMessage("");
      setCategory(CATEGORIES[0]);
      setSuccess(
        "Your request has been sent. We will reply here and by email as soon as we can.",
      );
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(tickets);

  return (
    <div>
      <PageHeader
        title="Support"
        subtitle="Answers to common questions, plus a direct line to our team."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm sm:p-6">
        <h2 className="px-2 text-lg font-bold text-slate-900 dark:text-slate-100">
          Frequently asked questions
        </h2>
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
          {FAQS.map((faq, index) => {
            const open = openFaq === index;
            return (
              <li key={faq.question}>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={`faq-panel-${index}`}
                  onClick={() => setOpenFaq(open ? null : index)}
                  className="flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-2 py-4 text-left font-bold text-slate-900 dark:text-slate-100 transition hover:bg-slate-50 dark:hover:bg-slate-800/60 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-violet-600"
                >
                  <span className="min-w-0">{faq.question}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={`h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300 transition-transform ${
                      open ? "rotate-180" : ""
                    }`}
                  />
                </button>
                {open && (
                  <p
                    id={`faq-panel-${index}`}
                    className="px-2 pb-5 text-sm leading-relaxed text-slate-600 dark:text-slate-300"
                  >
                    {faq.answer}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
          <LifeBuoy
            className="h-5 w-5 text-violet-600 dark:text-violet-300"
            aria-hidden="true"
          />
          Contact support
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Still stuck? Send us a message and we will get back to you.
        </p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="ticket-subject" className={labelClass}>
                Subject
              </label>
              <input
                id="ticket-subject"
                type="text"
                required
                maxLength={120}
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="e.g. Transfer not received"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="ticket-category" className={labelClass}>
                Category
              </label>
              <select
                id="ticket-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className={inputClass}
              >
                {CATEGORIES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="ticket-message" className={labelClass}>
              Message
            </label>
            <textarea
              id="ticket-message"
              required
              rows={5}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe what happened, including dates and amounts if they help."
              className={`${inputClass} resize-y`}
            />
          </div>
          <button
            type="submit"
            disabled={submitting}
            className={`${primaryButtonClass} w-full sm:w-auto`}
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="h-4 w-4" aria-hidden="true" />
            )}
            {submitting ? "Sending…" : "Send request"}
          </button>
        </form>
      </section>

      <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
          Your requests
        </h2>
        {loading ? (
          <LoadingCard label="Loading your requests…" />
        ) : tickets.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
            You have not contacted support yet. Requests you send will appear
            here with their status.
          </p>
        ) : (
          <div ref={listRef} className="scroll-mt-24">
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {pageItems.map((ticket) => (
              <li key={ticket.id} className="py-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-bold text-slate-900 dark:text-slate-100">
                    {ticket.subject}
                  </p>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-bold capitalize ${statusBadgeClass(ticket.status)}`}
                  >
                    {ticket.status.replaceAll("_", " ")}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 break-words text-sm text-slate-600 dark:text-slate-300">
                  {ticket.message}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  {ticket.category} · {formatTxDateTime(ticket.created_at)}
                </p>
              </li>
            ))}
          </ul>
          <Pagination
            page={page}
            totalPages={totalPages}
            onPageChange={setPage}
            label="Support requests"
          />
          </div>
        )}
      </section>
    </div>
  );
}
