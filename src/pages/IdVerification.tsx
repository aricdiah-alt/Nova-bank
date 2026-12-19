import { useCallback, useEffect, useState, type FormEvent } from "react";
import { BadgeCheck, Loader2, Lock, ShieldCheck } from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatTxDate } from "../lib/banking";
import {
  ErrorBanner,
  LoadingCard,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
} from "../components/banking";
import { SettingsPageHeader, dbErrorMessage } from "./SettingsIndex";

interface IdVerificationRow {
  id: string;
  user_id: string;
  id_type: string;
  id_number: string;
  legal_name: string;
  date_of_birth: string;
  status: string;
  created_at: string;
  updated_at: string;
}

const ID_TYPES = [
  "NIN",
  "International passport",
  "Driver licence",
  "Voter card",
];

function statusBadgeClass(status: string): string {
  const lower = status.toLowerCase();
  if (lower === "approved" || lower === "verified") {
    return "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300";
  }
  if (lower === "rejected" || lower === "declined") {
    return "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300";
  }
  return "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300";
}

function maskIdNumber(idNumber: string): string {
  const trimmed = idNumber.trim();
  if (trimmed.length <= 4) return "••••";
  return `•••• ${trimmed.slice(-4)}`;
}

function ageOn(dateOfBirth: Date, today: Date): number {
  let age = today.getFullYear() - dateOfBirth.getFullYear();
  const monthDiff = today.getMonth() - dateOfBirth.getMonth();
  if (
    monthDiff < 0 ||
    (monthDiff === 0 && today.getDate() < dateOfBirth.getDate())
  ) {
    age -= 1;
  }
  return age;
}

export default function IdVerification() {
  const { user } = useAuth();
  const [verification, setVerification] =
    useState<IdVerificationRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [idType, setIdType] = useState(ID_TYPES[0]);
  const [idNumber, setIdNumber] = useState("");
  const [legalName, setLegalName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await requireSupabase()
        .from("id_verifications")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (err) throw err;
      setVerification((data as IdVerificationRow | null) ?? null);
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = verification?.status.toLowerCase() ?? "";
  const showForm = !verification || status === "rejected" || status === "declined";
  const todayIso = new Date().toISOString().slice(0, 10);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user || submitting) return;
    setError(null);
    setSuccess(null);
    if (legalName.trim().length < 2) {
      setError("Enter your full legal name exactly as it appears on your ID.");
      return;
    }
    if (idNumber.trim().length < 4) {
      setError("Enter the number printed on your ID.");
      return;
    }
    const dob = new Date(`${dateOfBirth}T00:00:00`);
    if (!dateOfBirth || Number.isNaN(dob.getTime())) {
      setError("Enter your date of birth.");
      return;
    }
    if (ageOn(dob, new Date()) < 18) {
      setError("You must be 18 or older to verify your identity.");
      return;
    }
    setSubmitting(true);
    try {
      const { data, error: err } = await requireSupabase()
        .from("id_verifications")
        .insert({
          user_id: user.id,
          id_type: idType,
          id_number: idNumber.trim(),
          legal_name: legalName.trim(),
          date_of_birth: dateOfBirth,
          status: "pending",
        })
        .select("*")
        .single();
      if (err) throw err;
      setVerification(data as IdVerificationRow);
      setIdNumber("");
      setSuccess(
        "Your ID details have been submitted. We will review them and update the status here.",
      );
    } catch (err) {
      setError(dbErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <SettingsPageHeader
        title="ID Verification"
        subtitle="Verify your identity to keep your account secure."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <LoadingCard label="Loading your verification status…" />
      ) : (
        <>
          {verification && (
            <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
                  <BadgeCheck
                    className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300"
                    aria-hidden="true"
                  />
                  Verification status
                </h2>
                <span
                  className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold capitalize ${statusBadgeClass(verification.status)}`}
                >
                  {verification.status.replaceAll("_", " ")}
                </span>
              </div>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">
                    ID type
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {verification.id_type}
                  </dd>
                </div>
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">
                    ID number
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {maskIdNumber(verification.id_number)}
                  </dd>
                </div>
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">
                    Legal name
                  </dt>
                  <dd className="mt-0.5 break-words font-semibold text-slate-900 dark:text-slate-100">
                    {verification.legal_name}
                  </dd>
                </div>
                <div>
                  <dt className="font-bold text-slate-500 dark:text-slate-400">
                    Submitted
                  </dt>
                  <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                    {formatTxDate(verification.created_at)}
                  </dd>
                </div>
              </dl>
              {status === "pending" && (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                  Your details are being reviewed. There is nothing else you
                  need to do right now.
                </p>
              )}
              {(status === "approved" || status === "verified") && (
                <p className="mt-4 flex items-start gap-2 text-sm font-semibold text-teal-700 dark:text-teal-300">
                  <ShieldCheck
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  Your identity is verified. Thank you.
                </p>
              )}
              {(status === "rejected" || status === "declined") && (
                <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                  We could not verify those details. Check them against your
                  ID and submit again below.
                </p>
              )}
            </section>
          )}

          {showForm && (
            <section className="mt-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {verification ? "Submit your ID again" : "Submit your ID"}
              </h2>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Enter the details exactly as they appear on your ID. You must
                be 18 or older.
              </p>
              <form onSubmit={handleSubmit} className="mt-6 space-y-5">
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="id-type" className={labelClass}>
                      ID type
                    </label>
                    <select
                      id="id-type"
                      value={idType}
                      onChange={(e) => setIdType(e.target.value)}
                      className={inputClass}
                    >
                      {ID_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {type}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="id-number" className={labelClass}>
                      ID number
                    </label>
                    <input
                      id="id-number"
                      type="text"
                      autoComplete="off"
                      required
                      maxLength={40}
                      value={idNumber}
                      onChange={(e) => setIdNumber(e.target.value)}
                      placeholder="Number printed on your ID"
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="legal-name" className={labelClass}>
                      Full legal name
                    </label>
                    <input
                      id="legal-name"
                      type="text"
                      autoComplete="name"
                      required
                      maxLength={120}
                      value={legalName}
                      onChange={(e) => setLegalName(e.target.value)}
                      placeholder="As shown on your ID"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="date-of-birth" className={labelClass}>
                      Date of birth
                    </label>
                    <input
                      id="date-of-birth"
                      type="date"
                      autoComplete="bday"
                      required
                      max={todayIso}
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className={`${primaryButtonClass} w-full sm:w-auto`}
                >
                  {submitting && (
                    <Loader2
                      className="h-4 w-4 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  {submitting ? "Submitting…" : "Submit for verification"}
                </button>
              </form>
            </section>
          )}

          <p className="mt-5 flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
            <Lock
              className="mt-0.5 h-4 w-4 shrink-0 text-teal-600 dark:text-teal-300"
              aria-hidden="true"
            />
            <span>
              Your ID details are used only to verify your identity and keep
              your account secure. They are never sold or shared for
              marketing, and your full ID number is never shown on this page.
            </span>
          </p>
        </>
      )}
    </div>
  );
}
