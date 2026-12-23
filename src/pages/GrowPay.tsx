import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Bitcoin,
  Building2,
  Check,
  Clock3,
  Copy,
  Landmark,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import { friendlyError } from "../lib/banking";
import type { PaymentBankDetails, WalletType } from "../lib/types";
import { walletKind } from "../lib/wallets";
import {
  PLAN_PAYMENT_SETUP_MESSAGE,
  clearPlanDraft,
  isPlanPaymentSetupError,
  loadPlanDraft,
  loadPlanResult,
  savePlanResult,
  type PlanPaymentDraft,
} from "../lib/planPayment";
import { KycPrompt, useKycStatus } from "../components/KycGate";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

function useDraft(): PlanPaymentDraft | null {
  const location = useLocation();
  const stateDraft = (location.state as { draft?: PlanPaymentDraft } | null)
    ?.draft;
  return useMemo(() => stateDraft ?? loadPlanDraft(), [stateDraft]);
}

function Progress({ step }: { step: 1 | 2 | 3 }) {
  const labels = ["Plan details", "Payment method", "Make payment"];
  return (
    <ol
      aria-label="Payment progress"
      className="mt-6 flex flex-wrap items-center gap-2 text-xs font-bold"
    >
      {labels.map((label, index) => {
        const n = index + 1;
        const state =
          n < step ? "done" : n === step ? "current" : "upcoming";
        return (
          <li key={label} className="flex items-center gap-2">
            <span
              aria-current={state === "current" ? "step" : undefined}
              className={`inline-flex min-h-11 items-center gap-2 rounded-full px-4 py-2 ${
                state === "current"
                  ? "nova-gradient text-white shadow-lg shadow-violet-600/25"
                  : state === "done"
                    ? "bg-teal-50 text-teal-700 dark:bg-teal-950 dark:text-teal-300"
                    : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400"
              }`}
            >
              {state === "done" ? (
                <Check className="h-4 w-4" aria-hidden="true" />
              ) : (
                <span aria-hidden="true">{n}</span>
              )}
              {label}
            </span>
            {n < labels.length && (
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                →
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function DraftSummary({ draft }: { draft: PlanPaymentDraft }) {
  return (
    <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {draft.title}
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {draft.summary}
          </p>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Payment reference:{" "}
            <strong className="break-all text-slate-800 dark:text-slate-100">
              {draft.reference}
            </strong>
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
            Amount to pay
          </p>
          <p className="text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {formatUsd(draft.amountDue)}
          </p>
        </div>
      </div>
    </section>
  );
}

function NoDraft() {
  return (
    <div>
      <PageHeader
        title="Pay for your plan"
        subtitle="Choose how you want to pay."
      />
      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <p className="font-bold text-slate-900 dark:text-slate-100">
          No plan payment in progress
        </p>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Start by opening a DPS plan or a fixed deposit, then choose your
          payment method here.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <Link to="/app/dps" className={primaryButtonClass}>
            Open a DPS plan
          </Link>
          <Link to="/app/fdr" className={secondaryButtonClass}>
            Open a fixed deposit
          </Link>
        </div>
      </section>
    </div>
  );
}

/** Step 2: choose crypto payment or bank transfer. */
export function GrowPayChoose() {
  const draft = useDraft();
  const navigate = useNavigate();
  const kyc = useKycStatus();

  if (!draft) return <NoDraft />;

  return (
    <div>
      <PageHeader
        title="Choose payment method"
        subtitle="Pay for your plan by crypto payment or bank transfer. Your plan activates once we approve your payment."
      />
      <Progress step={2} />
      <DraftSummary draft={draft} />

      {!kyc.loading && !kyc.approved && (
        <KycPrompt status={kyc.status} feature="Paying for this plan is restricted." />
      )}

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <button
          type="button"
          disabled={!kyc.approved}
          onClick={() =>
            navigate("/app/grow/pay/crypto", { state: { draft } })
          }
          className="min-h-11 rounded-3xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-violet-300 hover:shadow disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-orange-100 text-orange-600 dark:bg-orange-950 dark:text-orange-300">
            <Bitcoin className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="mt-4 block text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Crypto payment
          </span>
          <span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">
            Choose a crypto network we support and send to the wallet
            address shown.
          </span>
        </button>
        <button
          type="button"
          disabled={!kyc.approved}
          onClick={() =>
            navigate("/app/grow/pay/bank", { state: { draft } })
          }
          className="min-h-11 rounded-3xl border border-slate-200 bg-white p-6 text-left shadow-sm transition hover:border-violet-300 hover:shadow disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-violet-700"
        >
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-100 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
            <Building2 className="h-6 w-6" aria-hidden="true" />
          </span>
          <span className="mt-4 block text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Bank transfer
          </span>
          <span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">
            Transfer to our bank account using the details shown, with your
            payment reference.
          </span>
        </button>
      </div>

      <div className="mt-6">
        <Link
          to={draft.kind === "dps" ? "/app/dps" : "/app/fdr"}
          className={secondaryButtonClass}
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          Back to plan details
        </Link>
      </div>
    </div>
  );
}

function CopyRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 dark:bg-slate-800/60">
      <div className="min-w-0">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-400">
          {label}
        </p>
        <p
          className={`mt-0.5 break-all font-bold text-slate-900 dark:text-slate-100 ${mono ? "font-mono text-sm" : ""}`}
        >
          {value}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void copy()}
        aria-label={`Copy ${label.toLowerCase()}`}
        className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border border-slate-300 bg-white px-4 text-sm font-bold text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        {copied ? (
          <Check className="h-4 w-4 text-teal-600" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/** Step 3: bank details or crypto network, then submit for approval. */
export function GrowPayMethod() {
  const { method } = useParams();
  const draft = useDraft();
  const navigate = useNavigate();
  const { user } = useAuth();
  const kyc = useKycStatus();
  const isBank = method === "bank";

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [setupNeeded, setSetupNeeded] = useState(false);
  const [bankDetails, setBankDetails] =
    useState<PaymentBankDetails | null>(null);
  const [cryptos, setCryptos] = useState<WalletType[]>([]);
  const [cryptoCode, setCryptoCode] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (isBank) {
        const { data, error: queryError } = await requireSupabase()
          .from("site_settings")
          .select("value")
          .eq("key", "payment_bank_details")
          .maybeSingle();
        if (queryError) throw queryError;
        const value = (data as { value?: Partial<PaymentBankDetails> } | null)
          ?.value;
        setBankDetails({
          bank_name: value?.bank_name ?? "",
          account_name: value?.account_name ?? "",
          account_number: value?.account_number ?? "",
          instructions: value?.instructions ?? "",
        });
      } else {
        const { data, error: queryError } = await requireSupabase()
          .from("wallet_types")
          .select("*")
          .eq("is_active", true)
          .order("sort_order", { ascending: true })
          .order("code", { ascending: true });
        if (queryError) throw queryError;
        const rows = ((data as WalletType[] | null) ?? []).filter(
          (type) =>
            walletKind(type) === "crypto" &&
            Boolean(type.deposit_address?.trim()),
        );
        setCryptos(rows);
        setCryptoCode((prev) =>
          rows.some((row) => row.code === prev) ? prev : (rows[0]?.code ?? ""),
        );
      }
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
  }, [isBank]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedCrypto =
    cryptos.find((row) => row.code === cryptoCode) ?? null;
  const bankReady = Boolean(bankDetails?.account_number.trim());
  const canSubmit =
    Boolean(draft) &&
    kyc.approved &&
    !setupNeeded &&
    (isBank ? bankReady : Boolean(selectedCrypto));

  async function submit() {
    if (!draft || !user || submitting) return;
    setError(null);
    // Re-check KYC right before submitting, not just on page load.
    const status = await kyc.refresh();
    if (status !== "approved") {
      setError(
        "Your KYC must be approved before you can pay for this plan. Complete your ID verification first.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "create_plan_payment_request",
        {
          p_kind: draft.kind,
          p_account_id: draft.accountId,
          p_amount: draft.amountDue,
          p_term_months: draft.termMonths,
          p_interest_rate: draft.interestRate,
          p_method: isBank ? "bank" : "crypto",
          p_crypto_code: isBank ? null : cryptoCode,
          p_reference: draft.reference,
        },
      );
      if (rpcError) throw rpcError;
      const result = data as {
        reference?: string;
        amount?: number;
      } | null;
      savePlanResult({
        kind: draft.kind,
        amount: Number(result?.amount ?? draft.amountDue),
        reference: result?.reference ?? draft.reference,
        method: isBank ? "bank" : "crypto",
      });
      clearPlanDraft();
      navigate("/app/grow/pay/success", { replace: true });
    } catch (err) {
      if (isPlanPaymentSetupError(err)) {
        setSetupNeeded(true);
      } else {
        const message = friendlyError(err);
        setError(
          /KYC_REQUIRED/i.test(message)
            ? "Your KYC must be approved before you can pay for this plan. Complete your ID verification first."
            : message,
        );
      }
      setSubmitting(false);
    }
  }

  if (!draft) return <NoDraft />;
  if (method !== "bank" && method !== "crypto") return <NoDraft />;

  return (
    <div>
      <PageHeader
        title={isBank ? "Pay by bank transfer" : "Pay with crypto"}
        subtitle={
          isBank
            ? "Transfer the amount to the bank account below, using your payment reference, then confirm below."
            : "Select a crypto network, send the amount to the wallet address shown, then confirm below."
        }
      />
      <Progress step={3} />
      <DraftSummary draft={draft} />

      {!kyc.loading && !kyc.approved && (
        <KycPrompt status={kyc.status} feature="Paying for this plan is restricted." />
      )}
      {setupNeeded && <ErrorBanner message={PLAN_PAYMENT_SETUP_MESSAGE} />}
      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : (
        <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-6">
          {isBank ? (
            bankReady && bankDetails ? (
              <div className="space-y-3">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-slate-100">
                  <Landmark className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                  Bank details
                </h2>
                <CopyRow label="Bank name" value={bankDetails.bank_name} />
                <CopyRow label="Account name" value={bankDetails.account_name} />
                <CopyRow
                  label="Account number"
                  value={bankDetails.account_number}
                  mono
                />
                <CopyRow label="Amount to pay" value={formatUsd(draft.amountDue)} />
                <CopyRow
                  label="Payment reference"
                  value={draft.reference}
                  mono
                />
                {bankDetails.instructions.trim() && (
                  <p className="rounded-2xl bg-violet-50 px-4 py-3 text-sm text-slate-700 dark:bg-violet-950 dark:text-slate-200">
                    {bankDetails.instructions}
                  </p>
                )}
                <p className="flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                  Use the payment reference above as your transfer narration
                  so we can match your payment to this plan.
                </p>
              </div>
            ) : (
              !setupNeeded && (
                <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                  Bank transfer details have not been set up yet. Please
                  contact support, or go back and pay with crypto instead.
                </p>
              )
            )
          ) : cryptos.length === 0 ? (
            <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
              No crypto network is available right now. Please contact
              support, or go back and pay by bank transfer instead.
            </p>
          ) : (
            <div className="space-y-4">
              <div>
                <label htmlFor="plan-crypto" className={labelClass}>
                  Select crypto network
                </label>
                <select
                  id="plan-crypto"
                  value={cryptoCode}
                  onChange={(event) => setCryptoCode(event.target.value)}
                  className={inputClass}
                >
                  {cryptos.map((row) => (
                    <option key={row.code} value={row.code}>
                      {row.name} ({row.code})
                      {row.network ? ` - ${row.network}` : ""}
                    </option>
                  ))}
                </select>
              </div>
              {selectedCrypto && (
                <>
                  <div className="flex flex-wrap items-start gap-4">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(selectedCrypto.deposit_address ?? "")}`}
                      alt={`QR code for the ${selectedCrypto.name} wallet address`}
                      className="h-36 w-36 shrink-0 rounded-2xl border border-slate-200 bg-white p-2 dark:border-slate-700"
                      loading="lazy"
                    />
                    <div className="min-w-0 flex-1 space-y-3">
                      <CopyRow
                        label={`${selectedCrypto.name} wallet address${selectedCrypto.network ? ` (${selectedCrypto.network})` : ""}`}
                        value={selectedCrypto.deposit_address ?? ""}
                        mono
                      />
                      <CopyRow
                        label="Amount to pay (USD value)"
                        value={formatUsd(draft.amountDue)}
                      />
                      <CopyRow
                        label="Payment reference"
                        value={draft.reference}
                        mono
                      />
                    </div>
                  </div>
                  {selectedCrypto.instructions?.trim() && (
                    <p className="rounded-2xl bg-violet-50 px-4 py-3 text-sm text-slate-700 dark:bg-violet-950 dark:text-slate-200">
                      {selectedCrypto.instructions}
                    </p>
                  )}
                  <p className="flex items-start gap-2 text-sm text-slate-500 dark:text-slate-400">
                    <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
                    Send only {selectedCrypto.name}
                    {selectedCrypto.network
                      ? ` on the ${selectedCrypto.network} network`
                      : ""}{" "}
                    to this address, worth {formatUsd(draft.amountDue)}.
                    Sending on the wrong network can lose your payment.
                  </p>
                </>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              disabled={!canSubmit || submitting}
              onClick={() => void submit()}
              className={`${primaryButtonClass} w-full sm:w-auto`}
            >
              {submitting && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              I have made payment
            </button>
            <Link
              to="/app/grow/pay"
              state={{ draft }}
              className={secondaryButtonClass}
            >
              <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              Back to payment methods
            </Link>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Only confirm after you have sent the payment. Your plan shows as
            pending payment until we approve it.
          </p>
        </section>
      )}
    </div>
  );
}

/** Payment submitted: pending admin approval. */
export function GrowPaySuccess() {
  const result = loadPlanResult();
  return (
    <div>
      <PageHeader
        title="Payment pending approval"
        subtitle="We will activate your plan once your payment is confirmed."
      />
      <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900 sm:p-8">
        <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-amber-100 text-amber-600 dark:bg-amber-950 dark:text-amber-300">
          <Clock3 className="h-8 w-8" aria-hidden="true" />
        </span>
        <h2 className="mt-4 text-xl font-extrabold text-slate-900 dark:text-slate-100">
          Your payment is pending, waiting for approval. This usually takes
          a few minutes.
        </h2>
        {result && (
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {formatUsd(result.amount)} for your{" "}
            {result.kind === "dps" ? "DPS plan" : "fixed deposit"} by{" "}
            {result.method === "bank" ? "bank transfer" : "crypto payment"}.
            Reference{" "}
            <strong className="break-all text-slate-800 dark:text-slate-100">
              {result.reference}
            </strong>
            . Your plan shows as pending payment until it is approved.
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link to="/app" className={primaryButtonClass}>
            Back to dashboard
          </Link>
          <Link
            to={result?.kind === "fdr" ? "/app/fdr" : "/app/dps"}
            className={secondaryButtonClass}
          >
            View my {result?.kind === "fdr" ? "fixed deposits" : "DPS plans"}
          </Link>
        </div>
      </section>
    </div>
  );
}
