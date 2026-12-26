import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Mail, Send } from "lucide-react";
import {
  ErrorBanner,
  SuccessBanner,
  inputClass,
  labelClass,
} from "../banking";
import { Pagination, usePagination } from "../Pagination";
import {
  sendBroadcastEmail,
  sendTemplateTestEmail,
  type EmailData,
  type EmailTemplate,
} from "../../lib/email";
import { requireSupabase } from "../../lib/supabase";
import { useAuth } from "../../lib/auth";
import {
  AdminSectionHeader,
  SearchBox,
  cardClass,
  smallButtonClass,
  smallPrimaryButtonClass,
  useProfiles,
} from "./shared";

interface EmailLog {
  id: string;
  recipient: string;
  template: string;
  subject: string;
  status: string;
  error: string | null;
  created_at: string;
}

const GREETING_MESSAGE =
  "Season's Greetings from all of us at Nova Bank. Thank you for being part of our journey this year. Wishing you a joyful season and a prosperous New Year.";

interface TemplateInfo {
  id: EmailTemplate;
  name: string;
  when: string;
  subject: string;
  heading: string;
  intro: string;
  sample: EmailData;
}

/** Every email template, with sample data for preview and test sends. */
const EMAIL_TEMPLATE_TESTS: TemplateInfo[] = [
  {
    id: "welcome",
    name: "Welcome",
    when: "When a new customer signs up",
    subject: "Welcome to Nova Bank",
    heading: "Welcome to Nova Bank",
    intro:
      "Your Nova Bank account is ready. You can now add money, transfer, save with DPS and FDR, and apply for loans from your dashboard.",
    sample: { name: "John Doe" },
  },
  {
    id: "deposit_approved",
    name: "Deposit approved",
    when: "When admin approves a deposit request",
    subject: "Your deposit has been approved",
    heading: "Deposit approved",
    intro: "Good news, your deposit has been approved and credited to your wallet.",
    sample: {
      name: "John Doe",
      amount: "500.00 USDT",
      detail: "Crypto wallet (USDT-TRC20)",
      reference: "NB-DEP-100245",
    },
  },
  {
    id: "deposit_rejected",
    name: "Deposit rejected",
    when: "When admin rejects a deposit request",
    subject: "Your deposit could not be approved",
    heading: "Deposit not approved",
    intro:
      "We could not approve your deposit. Please check the amount and network, then try again or contact support.",
    sample: {
      name: "John Doe",
      amount: "500.00 USDT",
      detail: "Crypto wallet (USDT-TRC20)",
      reference: "NB-DEP-100245",
    },
  },
  {
    id: "withdrawal",
    name: "Withdrawal",
    when: "When a customer completes a withdrawal",
    subject: "Withdrawal successful",
    heading: "Withdrawal successful",
    intro: "Your withdrawal has been completed.",
    sample: {
      name: "John Doe",
      amount: "$250.00",
      detail: "To external bank account",
      reference: "NB-WDL-884120",
    },
  },
  {
    id: "transfer_sent",
    name: "Transfer sent",
    when: "When a customer sends a transfer",
    subject: "Transfer successful",
    heading: "Transfer successful",
    intro: "Your transfer has been sent successfully.",
    sample: {
      name: "John Doe",
      amount: "$1,000.00",
      detail: "To Jane Smith, Other Bank",
      reference: "NB-TRF-552310",
    },
  },
  {
    id: "transfer_received",
    name: "Transfer received",
    when: "When money is credited to a customer",
    subject: "You received money",
    heading: "Money received",
    intro: "Money has been credited to your Nova Bank account.",
    sample: {
      name: "John Doe",
      amount: "$1,000.00",
      detail: "From Jane Smith",
      reference: "NB-TRF-552311",
    },
  },
  {
    id: "transfer_failed",
    name: "Transfer failed",
    when: "When a transfer is blocked and cannot be completed",
    subject: "Transfer failed",
    heading: "Transfer failed",
    intro:
      "Your transfer could not be completed. No money was debited or moved from your account. Please contact our customer support to resolve the issue on your account before trying again.",
    sample: {
      name: "John Doe",
      amount: "$1,000.00",
      recipient: "Jane Smith",
      receiverBank: "Other Bank",
      accountNumber: "****6789",
      date: "24 Dec 2026, 5:34 PM",
      reason:
        "Please contact customer support to resolve the issue on your account.",
      reference: "NB-TRF-552312",
    },
  },
  {
    id: "conversion",
    name: "Wallet conversion",
    when: "When a customer converts between wallets",
    subject: "Wallet conversion complete",
    heading: "Conversion complete",
    intro: "Your wallet conversion has been completed.",
    sample: {
      name: "John Doe",
      amount: "$500.00",
      detail: "USD wallet to Euro wallet, received 460.00 EUR",
      reference: "NB-CNV-330145",
    },
  },
  {
    id: "loan_approved",
    name: "Loan approved",
    when: "When admin approves a loan application",
    subject: "Your loan has been approved",
    heading: "Loan approved",
    intro:
      "Congratulations, your loan application has been approved and the money has been paid into your account. Repayments are shown in your dashboard.",
    sample: {
      name: "John Doe",
      amount: "$5,000.00",
      detail: "12 months at 12% APR",
      reference: "NB-LOAN-20451",
    },
  },
  {
    id: "loan_rejected",
    name: "Loan rejected",
    when: "When admin rejects a loan application",
    subject: "Update on your loan application",
    heading: "Loan application update",
    intro:
      "We could not approve your loan application this time. You can review your details and apply again from your dashboard.",
    sample: {
      name: "John Doe",
      amount: "$5,000.00",
      detail: "12 months at 12% APR",
      reference: "NB-LOAN-20451",
    },
  },
  {
    id: "kyc_approved",
    name: "KYC approved",
    when: "When admin approves ID verification",
    subject: "Your ID verification is approved",
    heading: "KYC approved",
    intro:
      "Your identity verification has been approved. You now have full access to loans, DPS and FDR plans.",
    sample: { name: "John Doe", reference: "NB-KYC-77812" },
  },
  {
    id: "kyc_rejected",
    name: "KYC rejected",
    when: "When admin rejects ID verification",
    subject: "Your ID verification needs attention",
    heading: "KYC not approved",
    intro:
      "We could not approve your ID verification. Please sign in, check your details and submit again.",
    sample: { name: "John Doe", reference: "NB-KYC-77812" },
  },
  {
    id: "plan_payment_approved",
    name: "Plan payment approved",
    when: "When admin approves a DPS or FDR payment",
    subject: "Your plan payment has been approved",
    heading: "Plan activated",
    intro:
      "Your payment has been approved and your savings plan is now active. You can track it in your dashboard.",
    sample: {
      name: "John Doe",
      amount: "$2,000.00",
      detail: "FDR plan, 12 months",
      reference: "NB-PLAN-61027",
    },
  },
  {
    id: "plan_payment_rejected",
    name: "Plan payment rejected",
    when: "When admin rejects a DPS or FDR payment",
    subject: "Your plan payment could not be approved",
    heading: "Plan payment not approved",
    intro:
      "We could not approve your plan payment, so the plan was not activated. Please contact support if you already sent the money.",
    sample: {
      name: "John Doe",
      amount: "$2,000.00",
      detail: "FDR plan, 12 months",
      reference: "NB-PLAN-61027",
    },
  },
  {
    id: "support_reply",
    name: "Support reply",
    when: "When admin replies to a support ticket",
    subject: "Re: Help with my transfer",
    heading: "Support reply",
    intro:
      "Thank you for contacting us. Your transfer has been checked and completed successfully. Please let us know if you need anything else.",
    sample: {
      name: "John Doe",
      subject: "Help with my transfer",
      message:
        "Thank you for contacting us. Your transfer has been checked and completed successfully. Please let us know if you need anything else.",
    },
  },
  {
    id: "greeting",
    name: "Season's Greetings",
    when: "Admin broadcast greeting",
    subject: "Season's Greetings from Nova Bank",
    heading: "Season's Greetings",
    intro: GREETING_MESSAGE,
    sample: { name: "John Doe" },
  },
  {
    id: "custom",
    name: "Custom message",
    when: "Admin broadcast custom message",
    subject: "Important update from Nova Bank",
    heading: "Important update from Nova Bank",
    intro:
      "We have an important update for you. Sign in to your Nova Bank dashboard to see what is new.",
    sample: {
      name: "John Doe",
      subject: "Important update from Nova Bank",
      message:
        "We have an important update for you. Sign in to your Nova Bank dashboard to see what is new.",
    },
  },
];

export default function EmailBroadcastAdmin() {
  const { profileList } = useProfiles();
  const { user } = useAuth();
  const [testEmail, setTestEmail] = useState("");
  const [testEmailTouched, setTestEmailTouched] = useState(false);
  const [template, setTemplate] = useState<"greeting" | "custom">("greeting");
  const [subject, setSubject] = useState("Season's Greetings from Nova Bank");
  const [message, setMessage] = useState(GREETING_MESSAGE);
  const [audience, setAudience] = useState<"all" | "selected">("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<
    "test" | "broadcast" | "template" | null
  >(null);
  const [testerTemplate, setTesterTemplate] =
    useState<EmailTemplate>("deposit_approved");
  const [confirmSend, setConfirmSend] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notConfigured, setNotConfigured] = useState(false);
  const [logs, setLogs] = useState<EmailLog[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    try {
      const { data, error: queryError } = await requireSupabase()
        .from("email_logs")
        .select("id, recipient, template, subject, status, error, created_at")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (queryError) throw queryError;
      setLogs((data as EmailLog[] | null) ?? []);
      setLogsError(null);
    } catch {
      setLogs([]);
      setLogsError(
        "Email logs are not set up yet. Run db/phase19-email.sql in Supabase to record sent emails here.",
      );
    }
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  // Prefill the test recipient with the admin email; the admin can change
  // it to the email used for the Resend account.
  useEffect(() => {
    if (!testEmailTouched && user?.email) setTestEmail(user.email);
  }, [testEmailTouched, user?.email]);

  const visibleProfiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return profileList;
    return profileList.filter((profile) =>
      [profile.full_name, profile.email]
        .filter(Boolean)
        .some((value) => value!.toLowerCase().includes(query)),
    );
  }, [profileList, search]);

  const {
    pageItems: pagedLogs,
    page,
    totalPages,
    setPage,
    listRef,
  } = usePagination(logs, 10);

  function chooseTemplate(next: "greeting" | "custom") {
    setTemplate(next);
    if (next === "greeting") {
      setSubject("Season's Greetings from Nova Bank");
      setMessage(GREETING_MESSAGE);
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleSend(kind: "test" | "broadcast") {
    setSending(kind);
    setError(null);
    setSuccess(null);
    setConfirmSend(false);
    try {
      const result = await sendBroadcastEmail({
        template,
        subject: subject.trim(),
        message: message.trim(),
        audience: kind === "test" ? "test" : audience,
        recipientUserIds:
          kind === "broadcast" && audience === "selected"
            ? [...selectedIds]
            : undefined,
        testEmail: kind === "test" ? testEmail.trim() : undefined,
      });
      if (result.configured === false) {
        setNotConfigured(true);
        setError(result.error ?? "Email is not configured yet.");
        return;
      }
      setNotConfigured(false);
      if (result.ok) {
        setSuccess(
          kind === "test"
            ? `Test email sent to ${testEmail.trim() || "your admin email address"}. Check that inbox.`
            : `Broadcast sent to ${result.sent ?? 0} customer${result.sent === 1 ? "" : "s"}.`,
        );
      } else {
        setError(
          result.error ??
            `Email finished with ${result.sent ?? 0} sent and ${result.failed ?? 0} failed.`,
        );
      }
      await loadLogs();
    } finally {
      setSending(null);
    }
  }

  async function handleTemplateTest() {
    const info = EMAIL_TEMPLATE_TESTS.find((t) => t.id === testerTemplate);
    if (!info) return;
    setSending("template");
    setError(null);
    setSuccess(null);
    try {
      const result = await sendTemplateTestEmail(
        info.id,
        info.sample,
        testEmail.trim(),
      );
      if (result.configured === false) {
        setNotConfigured(true);
        setError(result.error ?? "Email is not configured yet.");
        return;
      }
      setNotConfigured(false);
      if (result.ok) {
        setSuccess(
          `${info.name} test email sent to ${testEmail.trim()}. Check that inbox.`,
        );
      } else {
        setError(result.error ?? "The test email could not be sent.");
      }
      await loadLogs();
    } finally {
      setSending(null);
    }
  }

  const testerInfo =
    EMAIL_TEMPLATE_TESTS.find((t) => t.id === testerTemplate) ??
    EMAIL_TEMPLATE_TESTS[0];
  const testerRows: [string, string][] = [];
  if (testerInfo.sample.amount)
    testerRows.push(["Amount", testerInfo.sample.amount]);
  if (testerInfo.sample.recipient)
    testerRows.push(["Recipient", testerInfo.sample.recipient]);
  if (testerInfo.sample.receiverBank)
    testerRows.push(["Receiver bank", testerInfo.sample.receiverBank]);
  if (testerInfo.sample.accountNumber)
    testerRows.push(["Account number", testerInfo.sample.accountNumber]);
  if (testerInfo.sample.detail)
    testerRows.push(["Details", testerInfo.sample.detail]);
  if (testerInfo.sample.date) testerRows.push(["Date", testerInfo.sample.date]);
  if (testerInfo.sample.reason)
    testerRows.push(["Reason", testerInfo.sample.reason]);
  if (testerInfo.sample.reference)
    testerRows.push(["Reference", testerInfo.sample.reference]);

  const recipientCount =
    audience === "all" ? profileList.length : selectedIds.size;

  return (
    <div>
      <AdminSectionHeader
        title="Email broadcast"
        subtitle="Send the Season's Greetings design or a custom message to all customers or selected customers. Transactional emails like deposits, transfers and decisions are sent automatically."
      />

      <div className="mt-4 space-y-3">
        {success && <SuccessBanner>{success}</SuccessBanner>}
        {error && <ErrorBanner message={error} />}
        {notConfigured && (
          <div className="rounded-3xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100">
            <p className="font-extrabold">Email is not switched on yet</p>
            <p className="mt-1">
              Create a free Resend account, then in Vercel open this project,
              Settings, Environment Variables, and add RESEND_API_KEY with
              your Resend key. Optionally add EMAIL_FROM, for example Nova
              Bank &lt;support@yourdomain&gt; once your domain is verified
              in Resend. Redeploy, then send a test email here.
            </p>
          </div>
        )}
      </div>

      <section className={`${cardClass} mt-5 border-2 !border-[#c9a227]`} aria-label="Email templates tester">
        <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
          All email templates ({EMAIL_TEMPLATE_TESTS.length}) - choose one to test
        </h3>
        <p className="mt-2 text-sm leading-6 text-slate-500 dark:text-slate-400">
          Welcome, deposit, withdrawal, transfer, conversion, loan, KYC,
          plan payment, support and more. Choose any template from the
          dropdown or tap a button below, preview it, then send a test to
          your email.
        </p>
        <div className="mt-4">
          <label htmlFor="template-tester-select" className={labelClass}>
            Choose email template
          </label>
          <select
            id="template-tester-select"
            value={testerTemplate}
            onChange={(event) =>
              setTesterTemplate(event.target.value as EmailTemplate)
            }
            className={inputClass}
          >
            {EMAIL_TEMPLATE_TESTS.map((info) => (
              <option key={info.id} value={info.id}>
                {info.name}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {EMAIL_TEMPLATE_TESTS.map((info) => (
                <button
                  key={info.id}
                  type="button"
                  onClick={() => setTesterTemplate(info.id)}
                  aria-pressed={testerTemplate === info.id}
                  className={`min-h-11 w-full rounded-2xl border px-3 py-2.5 text-left transition ${
                    testerTemplate === info.id
                      ? "border-[#13294b] bg-[#13294b]/5 dark:border-[#c9a227] dark:bg-white/5"
                      : "border-slate-200 hover:border-slate-300 dark:border-slate-700"
                  }`}
                >
                  <span className="block text-sm font-extrabold text-slate-800 dark:text-slate-100">
                    {info.name}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-slate-500 dark:text-slate-400">
                    {info.when}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-4">
              <label htmlFor="template-test-recipient" className={labelClass}>
                Test recipient email
              </label>
              <input
                id="template-test-recipient"
                type="email"
                value={testEmail}
                onChange={(event) => {
                  setTestEmailTouched(true);
                  setTestEmail(event.target.value);
                }}
                placeholder="Enter Resend account email"
                className={inputClass}
              />
              <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
                Same test recipient as above. Until your domain is verified
                in Resend, test emails only deliver to the email you used to
                create your Resend account.
              </p>
            </div>

            <button
              type="button"
              disabled={sending !== null || !testEmail.trim()}
              onClick={() => void handleTemplateTest()}
              className={`${smallPrimaryButtonClass} mt-4`}
            >
              {sending === "template" ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Send className="h-4 w-4" aria-hidden />
              )}
              Send {testerInfo.name} test
            </button>
          </div>

          <div aria-label="Template preview">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Subject:{" "}
              <span className="font-bold text-slate-800 dark:text-slate-100">
                {testerInfo.subject}
              </span>
            </p>
            <div className="mt-3 overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-700">
              <div className="bg-[#13294b] px-6 py-4 text-lg font-extrabold tracking-wide text-white">
                NOVA BANK
              </div>
              <div className="h-1 bg-[#c9a227]" />
              <div className="bg-white p-6 dark:bg-slate-900">
                {testerInfo.id === "greeting" ? (
                  <div className="rounded-3xl bg-[#13294b] px-6 py-8 text-center">
                    <p className="text-xs font-extrabold tracking-[3px] text-[#c9a227]">
                      NOVA BANK
                    </p>
                    <p className="mt-3 text-3xl font-extrabold text-white">
                      Season's Greetings
                    </p>
                    <div className="mx-auto mt-4 h-1 w-16 rounded bg-[#c9a227]" />
                  </div>
                ) : (
                  <p className="text-2xl font-extrabold text-[#13294b] dark:text-white">
                    {testerInfo.heading}
                  </p>
                )}
                <p className="mt-5 text-slate-700 dark:text-slate-200">
                  Hello John,
                </p>
                <p className="mt-3 whitespace-pre-wrap leading-7 text-slate-700 dark:text-slate-200">
                  {testerInfo.intro}
                </p>
                {testerRows.length > 0 && (
                  <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700">
                    {testerRows.map(([label, value]) => (
                      <div
                        key={label}
                        className="flex items-center justify-between gap-4 px-4 py-3 odd:bg-slate-50 dark:odd:bg-slate-800/60"
                      >
                        <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                          {label}
                        </span>
                        <span className="text-right text-sm font-bold text-slate-800 dark:text-slate-100">
                          {value}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
                  Thank you for banking with Nova Bank.
                </p>
                <p className="mt-4 text-[10px] leading-4 text-slate-400 opacity-35">
                  Nova Bank is a digital banking demonstration platform.
                  Balances are simulated and no real funds are held or moved.
                </p>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-slate-400 dark:text-slate-500">
              Preview uses sample data (John Doe, sample amounts and
              references). Real emails use each customer's own name, amount
              and reference.
            </p>
          </div>
        </div>
      </section>


      <h3 className="mt-8 text-lg font-extrabold text-slate-900 dark:text-white">Broadcast to customers</h3>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <section className={cardClass}>
          <h3 className="font-extrabold text-slate-900 dark:text-white">
            Compose
          </h3>
          <div className="mt-4 space-y-4">
            <div>
              <label htmlFor="email-template" className={labelClass}>
                Template
              </label>
              <select
                id="email-template"
                value={template}
                onChange={(event) =>
                  chooseTemplate(event.target.value as "greeting" | "custom")
                }
                className={inputClass}
              >
                <option value="greeting">Season's Greetings</option>
                <option value="custom">Custom message</option>
              </select>
            </div>
            <div>
              <label htmlFor="email-subject" className={labelClass}>
                Subject
              </label>
              <input
                id="email-subject"
                value={subject}
                onChange={(event) => setSubject(event.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="email-message" className={labelClass}>
                Message
              </label>
              <textarea
                id="email-message"
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                rows={6}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="email-audience" className={labelClass}>
                Audience
              </label>
              <select
                id="email-audience"
                value={audience}
                onChange={(event) =>
                  setAudience(event.target.value as "all" | "selected")
                }
                className={inputClass}
              >
                <option value="all">
                  All customers ({profileList.length})
                </option>
                <option value="selected">Selected customers</option>
              </select>
            </div>

            {audience === "selected" && (
              <div className="space-y-3">
                <SearchBox
                  value={search}
                  onChange={setSearch}
                  placeholder="Search customers"
                  label="Search customers"
                />
                <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
                  {visibleProfiles.map((profile) => (
                    <label
                      key={profile.id}
                      className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-slate-200 px-4 py-2 dark:border-slate-700"
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.has(profile.id)}
                        onChange={() => toggleSelected(profile.id)}
                        className="h-5 w-5 shrink-0"
                      />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                          {profile.full_name || profile.email}
                        </span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          {profile.email}
                        </span>
                      </span>
                    </label>
                  ))}
                  {visibleProfiles.length === 0 && (
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      No customers match that search.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="email-test-recipient" className={labelClass}>
                Test recipient email
              </label>
              <input
                id="email-test-recipient"
                type="email"
                value={testEmail}
                onChange={(event) => {
                  setTestEmailTouched(true);
                  setTestEmail(event.target.value);
                }}
                placeholder="Enter Resend account email"
                className={inputClass}
              />
              <p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-400">
                Until your domain is verified in Resend, test emails only
                deliver to the email you used to create your Resend account.
                Enter that email here.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={sending !== null || !testEmail.trim()}
                onClick={() => void handleSend("test")}
                className={smallButtonClass}
              >
                {sending === "test" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Mail className="h-4 w-4" aria-hidden />
                )}
                Send test to me
              </button>
              <button
                type="button"
                disabled={
                  sending !== null ||
                  recipientCount === 0 ||
                  !subject.trim() ||
                  !message.trim()
                }
                onClick={() => setConfirmSend(true)}
                className={smallPrimaryButtonClass}
              >
                {sending === "broadcast" ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                ) : (
                  <Send className="h-4 w-4" aria-hidden />
                )}
                Send broadcast
              </button>
            </div>

            {confirmSend && (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-900 dark:bg-amber-950">
                <p className="text-sm font-bold text-amber-900 dark:text-amber-100">
                  Send this email to {recipientCount} customer
                  {recipientCount === 1 ? "" : "s"}?
                </p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => void handleSend("broadcast")}
                    className={smallPrimaryButtonClass}
                  >
                    Yes, send now
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmSend(false)}
                    className={smallButtonClass}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        <section className={cardClass} aria-label="Email preview">
          <h3 className="font-extrabold text-slate-900 dark:text-white">
            Preview
          </h3>
          <div className="mt-4 overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-700">
            <div className="bg-[#13294b] px-6 py-4 text-lg font-extrabold tracking-wide text-white">
              NOVA BANK
            </div>
            <div className="h-1 bg-[#c9a227]" />
            <div className="bg-white p-6 dark:bg-slate-900">
              {template === "greeting" ? (
                <div className="rounded-3xl bg-[#13294b] px-6 py-8 text-center">
                  <p className="text-xs font-extrabold tracking-[3px] text-[#c9a227]">
                    NOVA BANK
                  </p>
                  <p className="mt-3 text-3xl font-extrabold text-white">
                    Season's Greetings
                  </p>
                  <div className="mx-auto mt-4 h-1 w-16 rounded bg-[#c9a227]" />
                </div>
              ) : (
                <p className="text-2xl font-extrabold text-[#13294b] dark:text-white">
                  {subject || "Message from Nova Bank"}
                </p>
              )}
              <p className="mt-5 text-slate-700 dark:text-slate-200">
                Hello there,
              </p>
              <p className="mt-3 whitespace-pre-wrap leading-7 text-slate-700 dark:text-slate-200">
                {message}
              </p>
              <p className="mt-5 text-sm text-slate-500 dark:text-slate-400">
                Thank you for banking with Nova Bank.
              </p>
            </div>
          </div>
          <p className="mt-3 text-xs leading-5 text-slate-400 dark:text-slate-500">
            Nova Bank is a digital banking demonstration platform. Balances
            are simulated and no real funds are held or moved.
          </p>
        </section>
      </div>

      <section className={`${cardClass} mt-5`}>
        <h3 className="font-extrabold text-slate-900 dark:text-white">
          Recent emails
        </h3>
        {logsError && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            {logsError}
          </p>
        )}
        {!logsError && logs.length === 0 && (
          <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
            No emails recorded yet.
          </p>
        )}
        <div ref={listRef} className="mt-4 space-y-3">
          {pagedLogs.map((log) => (
            <article
              key={log.id}
              className="rounded-2xl border border-slate-200 p-4 dark:border-slate-700"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="break-words font-bold text-slate-800 dark:text-slate-100">
                    {log.subject}
                  </p>
                  <p className="mt-1 break-all text-sm text-slate-500 dark:text-slate-400">
                    {log.recipient} · {log.template.replaceAll("_", " ")}
                  </p>
                  {log.error && (
                    <p className="mt-1 break-words text-sm text-red-600 dark:text-red-300">
                      {log.error}
                    </p>
                  )}
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-extrabold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                  {log.status.replaceAll("_", " ")}
                </span>
              </div>
              <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                {new Date(log.created_at).toLocaleString()}
              </p>
            </article>
          ))}
        </div>
        <Pagination
          page={page}
          totalPages={totalPages}
          onPageChange={setPage}
          label="Email logs"
        />
      </section>
    </div>
  );
}
