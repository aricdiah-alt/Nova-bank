import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  QrCode,
  ScanLine,
  Square,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

interface DetectedBarcode {
  rawValue?: string;
}

interface BarcodeDetectorLike {
  detect: (source: CanvasImageSource) => Promise<DetectedBarcode[]>;
}

type BarcodeDetectorCtor = new (options?: {
  formats?: string[];
}) => BarcodeDetectorLike;

function getBarcodeDetectorCtor(): BarcodeDetectorCtor | null {
  if (typeof window === "undefined") return null;
  const ctor = (
    window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }
  ).BarcodeDetector;
  return typeof ctor === "function" ? ctor : null;
}

interface ParsedPayment {
  accountNumber: string;
  amount?: string;
  description?: string;
  name?: string;
}

type ParseResult =
  | { kind: "slug"; slug: string }
  | { kind: "payment"; payment: ParsedPayment }
  | { kind: "invalid" };

function cleanAccountNumber(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const digits = String(raw).replace(/[\s-]/g, "");
  return /^\d{6,20}$/.test(digits) ? digits : null;
}

function cleanAmount(raw: unknown): string | undefined {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return String(Math.round(raw * 100) / 100);
  }
  if (typeof raw === "string") {
    const parsed = parseAmount(raw);
    if (parsed !== null) return String(parsed);
  }
  return undefined;
}

/**
 * Understand the payloads a Nova Bank QR code or payment code can hold:
 * a payment link URL, a JSON code, a plain account number, or text that
 * contains an account number.
 */
function parsePayload(rawText: string): ParseResult {
  const text = rawText.trim();
  if (!text) return { kind: "invalid" };

  if (!text.startsWith("{")) {
    const slugMatch = text.match(/\/pay\/([A-Za-z0-9_-]+)/);
    if (slugMatch && /^(https?:\/\/|\/)/i.test(text)) {
      return { kind: "slug", slug: slugMatch[1] };
    }
  }

  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const accountNumber = cleanAccountNumber(
        parsed.account ?? parsed.account_number ?? parsed.accountNumber,
      );
      if (!accountNumber) return { kind: "invalid" };
      return {
        kind: "payment",
        payment: {
          accountNumber,
          amount: cleanAmount(parsed.amount),
          description:
            typeof parsed.description === "string" && parsed.description.trim()
              ? parsed.description.trim()
              : undefined,
          name:
            typeof parsed.name === "string" && parsed.name.trim()
              ? parsed.name.trim()
              : typeof parsed.payee_name === "string" &&
                  parsed.payee_name.trim()
                ? parsed.payee_name.trim()
                : undefined,
        },
      };
    } catch {
      return { kind: "invalid" };
    }
  }

  const plain = cleanAccountNumber(text);
  if (plain) return { kind: "payment", payment: { accountNumber: plain } };

  const embedded = text.match(/\b\d{6,20}\b/);
  if (embedded) {
    const amountMatch = text.match(/\$\s?(\d+(?:\.\d{1,2})?)/);
    return {
      kind: "payment",
      payment: {
        accountNumber: embedded[0],
        amount: amountMatch ? cleanAmount(amountMatch[1]) : undefined,
      },
    };
  }

  return { kind: "invalid" };
}

interface TransferResult {
  new_balance?: number;
  reference?: string;
}

export default function ScanToPay() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [scanning, setScanning] = useState(false);
  const [startingCamera, setStartingCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const detectingRef = useRef(false);

  const [manualCode, setManualCode] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fromId, setFromId] = useState("");
  const [toNumber, setToNumber] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<{
    amount: number;
    toNumber: string;
    newBalance: number | null;
    reference: string | null;
  } | null>(null);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const accts = await fetchAccounts();
      setAccounts(accts);
      setFromId((current) =>
        accts.some((a) => a.id === current)
          ? current
          : (accts.find((a) => a.account_type === "checking")?.id ??
            accts[0]?.id ??
            ""),
      );
    } catch (err) {
      setError(`Could not load your accounts. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    detectingRef.current = false;
    setScanning(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [stopCamera]);

  const applyPayload = useCallback(
    (rawText: string): boolean => {
      const result = parsePayload(rawText);
      if (result.kind === "slug") {
        navigate(`/pay/${result.slug}`);
        return true;
      }
      if (result.kind === "invalid") return false;
      const { payment } = result;
      setToNumber(payment.accountNumber);
      if (payment.amount) setAmount(payment.amount);
      if (payment.description) setDescription(payment.description);
      setFormError(null);
      setManualError(null);
      setSuccess(null);
      setNotice(
        payment.name
          ? `Payment details for ${payment.name} filled in below. Check them, then confirm.`
          : "Payment details filled in below. Check them, then confirm.",
      );
      return true;
    },
    [navigate],
  );

  async function startCamera() {
    setCameraError(null);
    setNotice(null);
    const Detector = getBarcodeDetectorCtor();
    if (!navigator.mediaDevices?.getUserMedia || !Detector) {
      setCameraError(
        "QR scanning is not supported in this browser. Paste the payment code or link below instead.",
      );
      return;
    }
    setStartingCamera(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment" },
        audio: false,
      });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) {
        stopCamera();
        return;
      }
      video.srcObject = stream;
      await video.play();
      setScanning(true);
      const detector = new Detector({ formats: ["qr_code"] });
      scanTimerRef.current = window.setInterval(() => {
        if (detectingRef.current || !videoRef.current) return;
        if (videoRef.current.readyState < 2) return;
        detectingRef.current = true;
        detector
          .detect(videoRef.current)
          .then((codes) => {
            const raw = codes.find((code) => code.rawValue)?.rawValue;
            if (raw) {
              stopCamera();
              if (!applyPayload(raw)) {
                setCameraError(
                  "That QR code does not hold Nova Bank payment details. Try another code, or paste the payment code below.",
                );
              }
            }
          })
          .catch(() => undefined)
          .finally(() => {
            detectingRef.current = false;
          });
      }, 400);
    } catch (err) {
      stopCamera();
      const name =
        err instanceof Error ? err.name : "";
      setCameraError(
        name === "NotAllowedError" || name === "SecurityError"
          ? "Camera access was denied. Allow camera access in your browser settings, or paste the payment code or link below instead."
          : "The camera could not be started. Paste the payment code or link below instead.",
      );
    } finally {
      setStartingCamera(false);
    }
  }

  function submitManualCode() {
    if (!manualCode.trim()) {
      setManualError("Paste a payment code, payment link or account number first.");
      return;
    }
    if (!applyPayload(manualCode)) {
      setManualError(
        "We could not read payment details from that. Paste a Nova Bank payment link, a payment code, or an account number.",
      );
      return;
    }
    setManualCode("");
  }

  const fromAccount = accounts.find((a) => a.id === fromId) ?? null;
  const destinationNumber = toNumber.replace(/[\s-]/g, "");
  const parsed = parseAmount(amount);

  async function confirmPayment() {
    if (!fromAccount) {
      setFormError("Choose the account to pay from.");
      return;
    }
    if (!/^\d{6,20}$/.test(destinationNumber)) {
      setFormError("Enter a valid Nova Bank account number (digits only).");
      return;
    }
    if (destinationNumber === fromAccount.account_number) {
      setFormError(
        "You cannot pay the same account you are sending from. Choose a different destination.",
      );
      return;
    }
    if (parsed === null) {
      setFormError("Enter a valid amount, for example 25 or 25.50.");
      return;
    }
    if (parsed > Number(fromAccount.balance)) {
      setFormError(
        `Insufficient funds. Your ${fromAccount.account_type} balance is ${formatUsd(Number(fromAccount.balance))}.`,
      );
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "transfer_funds",
        {
          p_from_account_id: fromAccount.id,
          p_to_account_number: destinationNumber,
          p_amount: parsed,
          p_description: description.trim() || "Scan to pay",
        },
      );
      if (rpcError) throw rpcError;
      const result = (data as TransferResult | null) ?? {};
      setSuccess({
        amount: parsed,
        toNumber: destinationNumber,
        newBalance:
          result.new_balance !== undefined
            ? Number(result.new_balance)
            : null,
        reference: result.reference ?? null,
      });
      setNotice(null);
      void fetchAccounts().then(setAccounts).catch(() => undefined);
    } catch (err) {
      setFormError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const receiveAccount = useMemo(
    () =>
      accounts.find((a) => a.account_type === "checking") ??
      accounts[0] ??
      null,
    [accounts],
  );
  const displayName = useMemo(() => {
    const metadata = user?.user_metadata as
      | Record<string, unknown>
      | undefined;
    const fullName =
      typeof metadata?.full_name === "string" ? metadata.full_name.trim() : "";
    if (fullName) return fullName;
    return user?.email?.split("@")[0] ?? "Nova Bank customer";
  }, [user]);
  const paymentCode = receiveAccount
    ? JSON.stringify({
        account: receiveAccount.account_number,
        name: displayName,
      })
    : "";
  const qrImageUrl = paymentCode
    ? `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(paymentCode)}`
    : "";

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      setNotice("Copy did not work in this browser. Select the text and copy it manually.");
    }
  }

  return (
    <div>
      <PageHeader
        title="Scan to pay"
        subtitle="Scan a Nova Bank QR code, or paste a payment code or link, to pay another customer."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {notice && <SuccessBanner>{notice}</SuccessBanner>}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : success ? (
        <section className="mt-7 rounded-3xl border border-teal-200 dark:border-teal-900 bg-teal-50 dark:bg-teal-950 p-6 text-center shadow-sm sm:p-8">
          <CheckCircle2 className="mx-auto h-12 w-12 text-teal-600 dark:text-teal-300" />
          <h2 className="mt-3 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            Payment sent
          </h2>
          <p className="mx-auto mt-2 max-w-md break-words text-slate-600 dark:text-slate-300">
            You sent {formatUsd(success.amount)} to account{" "}
            {success.toNumber}.
            {success.newBalance !== null &&
              ` Your new balance is ${formatUsd(success.newBalance)}.`}
          </p>
          {success.reference && (
            <p className="mt-3 text-xs break-all text-slate-400 dark:text-slate-500">
              Reference {success.reference}
            </p>
          )}
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => {
                setSuccess(null);
                setToNumber("");
                setAmount("");
                setDescription("");
              }}
              className={primaryButtonClass}
            >
              <ScanLine className="h-4 w-4 shrink-0" /> Make another payment
            </button>
            <Link to="/app/transactions" className={secondaryButtonClass}>
              View transactions
            </Link>
          </div>
        </section>
      ) : (
        <div className="mt-7 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="min-w-0 space-y-5">
            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Scan a QR code
              </h2>
              <div className="mt-4 overflow-hidden rounded-2xl bg-slate-950">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  aria-label="Camera preview for QR scanning"
                  className={
                    scanning
                      ? "aspect-[4/3] w-full object-cover"
                      : "hidden aspect-[4/3] w-full object-cover"
                  }
                />
                {!scanning && (
                  <div className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 px-6 text-center text-slate-300">
                    <QrCode className="h-10 w-10" />
                    <p className="text-sm">
                      Point your camera at a Nova Bank QR code to fill in the
                      payment details.
                    </p>
                  </div>
                )}
              </div>
              {cameraError && (
                <p
                  role="alert"
                  className="mt-4 rounded-2xl bg-amber-50 dark:bg-amber-950 px-4 py-3 text-sm font-semibold text-amber-800 dark:text-amber-300"
                >
                  {cameraError}
                </p>
              )}
              <div className="mt-5 flex flex-wrap gap-3">
                {scanning ? (
                  <button
                    type="button"
                    onClick={stopCamera}
                    className={secondaryButtonClass}
                  >
                    <Square className="h-4 w-4 shrink-0" /> Stop camera
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void startCamera()}
                    disabled={startingCamera}
                    className={primaryButtonClass}
                  >
                    {startingCamera ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Camera className="h-4 w-4 shrink-0" />
                    )}
                    {startingCamera ? "Starting camera..." : "Start camera"}
                  </button>
                )}
              </div>

              <div className="mt-7 border-t border-slate-100 dark:border-slate-800 pt-6">
                <label htmlFor="manual-code" className={labelClass}>
                  Or paste a payment code or link
                </label>
                <textarea
                  id="manual-code"
                  rows={3}
                  autoComplete="off"
                  placeholder="Paste a payment link, payment code or account number"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  className={`${inputClass} resize-y break-all`}
                />
                {manualError && (
                  <p
                    role="alert"
                    className="mt-3 text-sm font-semibold text-rose-700 dark:text-rose-300"
                  >
                    {manualError}
                  </p>
                )}
                <button
                  type="button"
                  onClick={submitManualCode}
                  className={`${secondaryButtonClass} mt-4 w-full sm:w-auto`}
                >
                  <ScanLine className="h-4 w-4 shrink-0" /> Use this code
                </button>
              </div>
            </section>

            <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Confirm payment
              </h2>
              {accounts.length === 0 && !error ? (
                <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                  No accounts found yet. Accounts are created automatically
                  at sign-up.
                </p>
              ) : (
                <form
                  className="mt-4"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void confirmPayment();
                  }}
                >
                  <label htmlFor="scan-from-account" className={labelClass}>
                    Pay from account
                  </label>
                  <select
                    id="scan-from-account"
                    value={fromId}
                    onChange={(e) => setFromId(e.target.value)}
                    className={inputClass}
                  >
                    {accounts.map((acct) => (
                      <option key={acct.id} value={acct.id}>
                        {accountLabel(acct)} ·{" "}
                        {formatUsd(Number(acct.balance))}
                        {acct.status !== "active" ? ` (${acct.status})` : ""}
                      </option>
                    ))}
                  </select>
                  {fromAccount && (
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Available balance{" "}
                      {formatUsd(Number(fromAccount.balance))}
                    </p>
                  )}

                  <div className="mt-5">
                    <label htmlFor="scan-to-number" className={labelClass}>
                      Recipient account number
                    </label>
                    <input
                      id="scan-to-number"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="Enter account number"
                      value={toNumber}
                      onChange={(e) => setToNumber(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <div className="mt-5">
                    <label htmlFor="scan-amount" className={labelClass}>
                      Amount (USD)
                    </label>
                    <input
                      id="scan-amount"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="0.00"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <div className="mt-5">
                    <label htmlFor="scan-description" className={labelClass}>
                      Description (optional)
                    </label>
                    <input
                      id="scan-description"
                      type="text"
                      maxLength={120}
                      placeholder="What is this for?"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  {formError && (
                    <p
                      role="alert"
                      className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-semibold text-rose-700 dark:text-rose-300"
                    >
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
                  >
                    {submitting && (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    )}
                    {submitting
                      ? "Sending..."
                      : parsed !== null
                        ? `Pay ${formatUsd(parsed)}`
                        : "Confirm payment"}
                  </button>
                </form>
              )}
            </section>
          </div>

          <aside className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
              Receive money
            </h2>
            {receiveAccount ? (
              <div className="mt-4">
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  Your {receiveAccount.account_type} account number
                </p>
                <p className="mt-1 text-2xl font-extrabold break-all text-slate-900 dark:text-slate-100">
                  {receiveAccount.account_number}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    void copyText("account", receiveAccount.account_number)
                  }
                  className={`${secondaryButtonClass} mt-3 w-full`}
                >
                  {copiedKey === "account" ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0" />
                  )}
                  {copiedKey === "account"
                    ? "Copied"
                    : "Copy account number"}
                </button>

                <div className="mt-6 flex justify-center">
                  <img
                    src={qrImageUrl}
                    alt={`QR code to pay ${displayName}, Nova Bank account ${receiveAccount.account_number}`}
                    width={200}
                    height={200}
                    className="h-48 w-48 max-w-full rounded-2xl bg-white p-2 ring-1 ring-slate-200 dark:ring-slate-700"
                    loading="lazy"
                  />
                </div>
                <p className="mt-3 text-center text-xs text-slate-500 dark:text-slate-400">
                  Anyone with Nova Bank can scan this code on the Scan to pay
                  page to send money to your {receiveAccount.account_type}{" "}
                  account.
                </p>

                <label htmlFor="my-payment-code" className={`${labelClass} mt-6`}>
                  Your payment code
                </label>
                <textarea
                  id="my-payment-code"
                  readOnly
                  rows={3}
                  value={paymentCode}
                  onFocus={(e) => e.target.select()}
                  className={`${inputClass} resize-none break-all text-sm`}
                />
                <button
                  type="button"
                  onClick={() => void copyText("code", paymentCode)}
                  className={`${secondaryButtonClass} mt-3 w-full`}
                >
                  {copiedKey === "code" ? (
                    <Check className="h-4 w-4 shrink-0" />
                  ) : (
                    <Copy className="h-4 w-4 shrink-0" />
                  )}
                  {copiedKey === "code" ? "Copied" : "Copy payment code"}
                </button>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                No account found yet, so there is no code to share. Accounts
                are created automatically at sign-up.
              </p>
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
