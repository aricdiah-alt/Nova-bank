import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeftRight,
  BadgeCheck,
  Briefcase,
  Link2,
  Loader2,
  ReceiptText,
  Wallet,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { fetchAccounts } from "../lib/banking";
import { formatUsd } from "../lib/format";
import type { Account } from "../lib/types";
import {
  ErrorBanner,
  LoadingCard,
  PageHeader,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";
import { dbErrorMessage } from "./SettingsIndex";

interface BusinessAccountRow {
  id: string;
  user_id: string;
  business_name: string;
  business_type: string;
  registration_number: string | null;
  monthly_volume: string | null;
  status: string;
  account_id: string | null;
  created_at: string;
  updated_at: string;
}

const BUSINESS_TYPES = [
  "Sole proprietor",
  "Limited company",
  "Partnership",
  "Freelancer",
  "Other",
];

const MONTHLY_VOLUMES = [
  "Under $1,000",
  "$1,000 to $5,000",
  "$5,000 to $20,000",
  "$20,000 to $100,000",
  "Over $100,000",
];

const BENEFITS = [
  {
    icon: Wallet,
    title: "One place for business money",
    text: "Keep business income separate from your personal spending, linked to your checking account.",
  },
  {
    icon: Link2,
    title: "Payment links for customers",
    text: "Create payment links and share them anywhere so customers can pay you in USD.",
  },
  {
    icon: ReceiptText,
    title: "Clear records",
    text: "Every transfer in and out is recorded, so month end bookkeeping takes minutes.",
  },
];

export default function BusinessAccount() {
  const { user } = useAuth();
  const [business, setBusiness] = useState<BusinessAccountRow | null>(null);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState(BUSINESS_TYPES[0]);
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [monthlyVolume, setMonthlyVolume] = useState(MONTHLY_VOLUMES[0]);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [businessRes, accountRows] = await Promise.all([
        requireSupabase()
          .from("business_accounts")
          .select("*")
          .eq("user_id", user.id)
          .maybeSingle(),
        fetchAccounts().catch(() => [] as Account[]),
      ]);
      if (businessRes.error) throw businessRes.error;
      setBusiness((businessRes.data as BusinessAccountRow | null) ?? null);
      setAccounts(accountRows);
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const checking = accounts.find((a) => a.account_type === "checking");
  const linkedAccount =
    accounts.find((a) => business?.account_id && a.id === business.account_id) ??
    checking;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || submitting) return;
    const name = businessName.trim();
    if (name.length < 2) {
      setError("Enter your business name.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("business_accounts")
        .insert({
          user_id: user.id,
          business_name: name,
          business_type: businessType,
          registration_number: registrationNumber.trim() || null,
          monthly_volume: monthlyVolume,
          status: "active",
          account_id: checking?.id ?? null,
        })
        .select("*")
        .single();
      if (err) throw err;
      setBusiness(data as BusinessAccountRow);
      setSuccess(
        "Your business account is ready. You can now receive payments and send transfers under your business name.",
      );
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <PageHeader
        title="Business account"
        subtitle="Banking built for your business, in USD."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <LoadingCard label="Loading your business account…" />
      ) : business ? (
        <>
          <section className="nova-gradient relative mt-7 overflow-hidden rounded-[2rem] p-7 text-white shadow-xl shadow-violet-600/25 sm:p-9">
            <div className="absolute -top-16 -right-16 h-48 w-48 rounded-full bg-white/10 blur-2xl" />
            <div className="relative flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 text-sm font-semibold text-white/80">
                  <Briefcase className="h-4 w-4 shrink-0" aria-hidden="true" />
                  {business.business_type}
                </p>
                <h2 className="mt-2 truncate text-3xl font-extrabold tracking-tight">
                  {business.business_name}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold capitalize ${
                  business.status === "active"
                    ? "bg-teal-400/25 text-teal-50"
                    : "bg-amber-400/25 text-amber-50"
                }`}
              >
                <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {business.status}
              </span>
            </div>
            {linkedAccount ? (
              <div className="relative mt-7">
                <p className="text-sm font-semibold text-white/80">
                  Linked {linkedAccount.account_type} account ••{" "}
                  {linkedAccount.account_number.slice(-4)}
                </p>
                <p className="mt-1 text-4xl font-extrabold tracking-tight">
                  {formatUsd(Number(linkedAccount.balance))}
                </p>
              </div>
            ) : (
              <p className="relative mt-7 text-sm text-white/80">
                No linked account found yet. Your checking account will be
                linked once it is available.
              </p>
            )}
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Business details
            </h2>
            <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="font-bold text-slate-500 dark:text-slate-400">
                  Business name
                </dt>
                <dd className="mt-0.5 break-words font-semibold text-slate-900 dark:text-slate-100">
                  {business.business_name}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-500 dark:text-slate-400">
                  Business type
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {business.business_type}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-500 dark:text-slate-400">
                  Registration number
                </dt>
                <dd className="mt-0.5 break-words font-semibold text-slate-900 dark:text-slate-100">
                  {business.registration_number || "Not provided"}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-500 dark:text-slate-400">
                  Expected monthly volume
                </dt>
                <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                  {business.monthly_volume || "Not provided"}
                </dd>
              </div>
            </dl>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link to="/app/transfer" className={primaryButtonClass}>
                <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                Make a transfer
              </Link>
              <Link to="/app/payment-links" className={secondaryButtonClass}>
                <Link2 className="h-4 w-4" aria-hidden="true" />
                Payment links
              </Link>
            </div>
          </section>
        </>
      ) : (
        <>
          <section className="mt-7 grid gap-4 sm:grid-cols-3">
            {BENEFITS.map((benefit) => {
              const Icon = benefit.icon;
              return (
                <article
                  key={benefit.title}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h2 className="mt-4 font-bold text-slate-900 dark:text-slate-100">
                    {benefit.title}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {benefit.text}
                  </p>
                </article>
              );
            })}
          </section>

          <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Open your business account
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              Tell us about your business. It takes about a minute, and your
              business account links to your checking account.
            </p>
            <form onSubmit={handleSubmit} className="mt-6 space-y-5">
              <div>
                <label htmlFor="business-name" className={labelClass}>
                  Business name
                </label>
                <input
                  id="business-name"
                  type="text"
                  autoComplete="organization"
                  required
                  maxLength={120}
                  value={businessName}
                  onChange={(e) => setBusinessName(e.target.value)}
                  placeholder="e.g. Progency Studio"
                  className={inputClass}
                />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <label htmlFor="business-type" className={labelClass}>
                    Business type
                  </label>
                  <select
                    id="business-type"
                    value={businessType}
                    onChange={(e) => setBusinessType(e.target.value)}
                    className={inputClass}
                  >
                    {BUSINESS_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="monthly-volume" className={labelClass}>
                    Expected monthly volume
                  </label>
                  <select
                    id="monthly-volume"
                    value={monthlyVolume}
                    onChange={(e) => setMonthlyVolume(e.target.value)}
                    className={inputClass}
                  >
                    {MONTHLY_VOLUMES.map((range) => (
                      <option key={range} value={range}>
                        {range}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="registration-number" className={labelClass}>
                  Registration number{" "}
                  <span className="font-semibold text-slate-400 dark:text-slate-500">
                    (optional)
                  </span>
                </label>
                <input
                  id="registration-number"
                  type="text"
                  autoComplete="off"
                  maxLength={60}
                  value={registrationNumber}
                  onChange={(e) => setRegistrationNumber(e.target.value)}
                  placeholder="e.g. RC 1234567"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className={`${primaryButtonClass} w-full sm:w-auto`}
              >
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {submitting ? "Opening your account…" : "Open business account"}
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
}
