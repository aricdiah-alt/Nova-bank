import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Bitcoin, Building2, LifeBuoy, Loader2, Mail } from "lucide-react";
import { ErrorBanner, SkeletonRows, SuccessBanner } from "../banking";
import { requireSupabase } from "../../lib/supabase";
import { friendlyError } from "../../lib/banking";
import { isPlanPaymentSetupError, PLAN_PAYMENT_SETUP_MESSAGE } from "../../lib/planPayment";
import type { PaymentBankDetails } from "../../lib/types";
import { isValidSupportEmail } from "../../lib/supportEmail";
import {
  AdminSectionHeader,
  cardClass,
  inputClass,
  labelClass,
  smallPrimaryButtonClass,
} from "./shared";

const EMPTY: PaymentBankDetails = {
  bank_name: "",
  account_name: "",
  account_number: "",
  instructions: "",
};

/**
 * Admin payment settings for DPS/FDR plan payments. Bank transfer
 * details are stored in site_settings and shown to customers on the
 * bank transfer payment page. Crypto networks and addresses are the
 * wallet types managed in Admin, Wallets.
 */
export default function PaymentSettingsAdmin() {
  const [details, setDetails] = useState<PaymentBankDetails>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [supportEmail, setSupportEmail] = useState("");
  const [savingEmail, setSavingEmail] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: queryError } = await requireSupabase()
        .from("site_settings")
        .select("key, value")
        .in("key", ["payment_bank_details", "support_email"]);
      if (queryError) throw queryError;
      const rows = (data ?? []) as {
        key: string;
        value?: Partial<PaymentBankDetails> & { email?: string };
      }[];
      const value = rows.find((row) => row.key === "payment_bank_details")
        ?.value;
      setSupportEmail(
        rows.find((row) => row.key === "support_email")?.value?.email ?? "",
      );
      setDetails({
        bank_name: value?.bank_name ?? "",
        account_name: value?.account_name ?? "",
        account_number: value?.account_number ?? "",
        instructions: value?.instructions ?? "",
      });
      setSetupNeeded(false);
    } catch (err) {
      if (isPlanPaymentSetupError(err)) {
        setSetupNeeded(true);
      } else {
        setError(friendlyError(err));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const cleaned: PaymentBankDetails = {
      bank_name: details.bank_name.trim(),
      account_name: details.account_name.trim(),
      account_number: details.account_number.trim(),
      instructions: details.instructions.trim(),
    };
    if (!cleaned.bank_name || !cleaned.account_name || !cleaned.account_number) {
      setError("Enter the bank name, account name and account number.");
      return;
    }
    setSaving(true);
    try {
      const { error: upsertError } = await requireSupabase()
        .from("site_settings")
        .upsert(
          {
            key: "payment_bank_details",
            value: cleaned,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "key" },
        );
      if (upsertError) throw upsertError;
      setDetails(cleaned);
      setSuccess(
        "Bank details saved. Customers paying for a DPS or FDR plan by bank transfer will see these details.",
      );
    } catch (err) {
      if (isPlanPaymentSetupError(err)) {
        setSetupNeeded(true);
      } else {
        setError(friendlyError(err));
      }
    } finally {
      setSaving(false);
    }
  }

  async function saveSupportEmail(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    const cleaned = supportEmail.trim();
    if (cleaned && !isValidSupportEmail(cleaned)) {
      setError("Enter a valid support email address, or leave it empty to turn the email button off.");
      return;
    }
    setSavingEmail(true);
    try {
      const { error: upsertError } = await requireSupabase()
        .from("site_settings")
        .upsert(
          {
            key: "support_email",
            value: { email: cleaned },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "key" },
        );
      if (upsertError) throw upsertError;
      setSupportEmail(cleaned);
      setSuccess(
        cleaned
          ? `Support email saved. The Contact support button on the failed transaction page now opens the user's email app addressed to ${cleaned}, and the address is shown there for copying.`
          : "Support email cleared. Contact support buttons will open the in-app support page again.",
      );
    } catch (err) {
      if (isPlanPaymentSetupError(err)) {
        setSetupNeeded(true);
      } else {
        setError(friendlyError(err));
      }
    } finally {
      setSavingEmail(false);
    }
  }

  const field = (
    id: keyof PaymentBankDetails,
    label: string,
    placeholder: string,
  ) => (
    <div>
      <label htmlFor={`payment-${id}`} className={labelClass}>
        {label}
      </label>
      <input
        id={`payment-${id}`}
        type="text"
        autoComplete="off"
        value={details[id]}
        onChange={(event) =>
          setDetails((prev) => ({ ...prev, [id]: event.target.value }))
        }
        placeholder={placeholder}
        className={`${inputClass} min-h-11`}
      />
    </div>
  );

  return (
    <div>
      <AdminSectionHeader
        title="Payment and support settings"
        subtitle="Bank details for DPS or FDR plan payments, and the support email customers use from the failed transaction page. Crypto networks are managed with your wallets."
      />

      {setupNeeded && <ErrorBanner message={PLAN_PAYMENT_SETUP_MESSAGE} />}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {success && <SuccessBanner>{success}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <form onSubmit={save} className={cardClass}>
            <h3 className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
              <Building2 className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
              Bank transfer details
            </h3>
            <div className="mt-4 space-y-4">
              {field("bank_name", "Bank name", "For example GTBank")}
              {field("account_name", "Account name", "Account holder name")}
              {field("account_number", "Account number", "0123456789")}
              <div>
                <label htmlFor="payment-instructions" className={labelClass}>
                  Instructions (optional)
                </label>
                <textarea
                  id="payment-instructions"
                  rows={3}
                  value={details.instructions}
                  onChange={(event) =>
                    setDetails((prev) => ({
                      ...prev,
                      instructions: event.target.value,
                    }))
                  }
                  placeholder="Anything customers should know before transferring"
                  className={`${inputClass} min-h-11`}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={saving || setupNeeded}
              className={`${smallPrimaryButtonClass} mt-5 w-full sm:w-auto`}
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              Save bank details
            </button>
          </form>

          <div className="space-y-4">
            <form onSubmit={saveSupportEmail} className={cardClass}>
              <h3 className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                <LifeBuoy className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                Support email
              </h3>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Shown on the failed transaction page. When a customer taps
                Contact support, their email app opens addressed to this
                email, and the address is displayed there so they can copy
                it manually. Leave empty to send customers to the in-app
                support page instead.
              </p>
              <div className="mt-4">
                <label htmlFor="support-email" className={labelClass}>
                  Support email address
                </label>
                <input
                  id="support-email"
                  type="email"
                  autoComplete="email"
                  inputMode="email"
                  value={supportEmail}
                  onChange={(event) => setSupportEmail(event.target.value)}
                  placeholder="For example support@novabank.com"
                  className={`${inputClass} min-h-11`}
                />
              </div>
              {supportEmail.trim() && isValidSupportEmail(supportEmail) && (
                <p className="mt-3 flex items-start gap-2 rounded-2xl bg-violet-50 px-4 py-3 text-sm text-slate-700 dark:bg-violet-950 dark:text-slate-200">
                  <Mail className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Customers will see: Or email us at{" "}
                    <span className="break-all font-bold">
                      {supportEmail.trim()}
                    </span>
                  </span>
                </p>
              )}
              <button
                type="submit"
                disabled={savingEmail || setupNeeded}
                className={`${smallPrimaryButtonClass} mt-5 w-full sm:w-auto`}
              >
                {savingEmail && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                Save support email
              </button>
            </form>

            <section className={cardClass} aria-label="Customer preview">
              <h3 className="font-extrabold text-slate-900 dark:text-white">
                What customers see
              </h3>
              {details.account_number.trim() ? (
                <dl className="mt-3 space-y-2 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="font-bold text-slate-500 dark:text-slate-400">Bank name</dt>
                    <dd className="break-words font-semibold text-slate-900 dark:text-white">
                      {details.bank_name || "Not set"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="font-bold text-slate-500 dark:text-slate-400">Account name</dt>
                    <dd className="break-words font-semibold text-slate-900 dark:text-white">
                      {details.account_name || "Not set"}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="font-bold text-slate-500 dark:text-slate-400">Account number</dt>
                    <dd className="break-all font-mono font-semibold text-slate-900 dark:text-white">
                      {details.account_number}
                    </dd>
                  </div>
                  {details.instructions.trim() && (
                    <p className="rounded-2xl bg-violet-50 px-4 py-3 text-slate-700 dark:bg-violet-950 dark:text-slate-200">
                      {details.instructions}
                    </p>
                  )}
                </dl>
              ) : (
                <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                  No bank details saved yet. Customers choosing bank transfer
                  will be told details are not set up and asked to contact
                  support.
                </p>
              )}
            </section>

            <section className={cardClass}>
              <h3 className="flex items-center gap-2 font-extrabold text-slate-900 dark:text-white">
                <Bitcoin className="h-5 w-5 shrink-0 text-orange-500" aria-hidden="true" />
                Crypto payment networks
              </h3>
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                Crypto options on the plan payment page come from the crypto
                wallets you set up, each with its network and deposit
                address. Add or edit them under Wallets.
              </p>
              <Link
                to="/admin?tab=wallets"
                className="mt-4 inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-slate-200 px-4 text-sm font-bold text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Manage crypto wallets
              </Link>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
