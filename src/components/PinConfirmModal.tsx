import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { KeyRound, Loader2, ShieldAlert, X } from "lucide-react";
import {
  SECURITY_SETTINGS_PATH,
  fetchPinHash,
  verifyPinAgainstHash,
} from "../lib/pin";
import {
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "./banking";

const MAX_ATTEMPTS = 5;

type ModalState = "checking" | "no-pin" | "enter" | "load-error" | "locked";

interface PinConfirmModalProps {
  open: boolean;
  userId: string | undefined;
  /** Short summary of what is being confirmed, e.g. amount and recipient. */
  summary?: ReactNode;
  confirmLabel?: string;
  onCancel: () => void;
  /**
   * Runs only after the correct PIN is entered. The modal shows a
   * loading state while it runs, then closes. Errors should be handled
   * by the caller (shown on the page behind the modal).
   */
  onVerified: () => Promise<void>;
}

/**
 * Transaction PIN confirmation gate for transfers. If the user has not
 * set a PIN yet, they are told to set one up in Security settings and
 * the transfer does not proceed.
 */
export default function PinConfirmModal({
  open,
  userId,
  summary,
  confirmLabel = "Confirm transfer",
  onCancel,
  onVerified,
}: PinConfirmModalProps) {
  const [state, setState] = useState<ModalState>("checking");
  const [pin, setPin] = useState("");
  const [storedHash, setStoredHash] = useState<string | null>(null);
  const [attempts, setAttempts] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [executing, setExecuting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = verifying || executing;

  const checkPin = useCallback(async () => {
    setState("checking");
    setError(null);
    try {
      const hash = await fetchPinHash(userId);
      setStoredHash(hash);
      setState(hash ? "enter" : "no-pin");
    } catch {
      setState("load-error");
    }
  }, [userId]);

  // Reset every time the modal opens.
  useEffect(() => {
    if (!open) return;
    setPin("");
    setAttempts(0);
    setError(null);
    setVerifying(false);
    setExecuting(false);
    void checkPin();
  }, [open, checkPin]);

  useEffect(() => {
    if (open && state === "enter") inputRef.current?.focus();
  }, [open, state]);

  // Escape closes, unless a transfer is already running.
  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !busy) onCancel();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy || state !== "enter" || pin.length !== 4 || !storedHash) return;
    setVerifying(true);
    setError(null);
    try {
      const correct = await verifyPinAgainstHash(pin, storedHash);
      if (!correct) {
        const nextAttempts = attempts + 1;
        setAttempts(nextAttempts);
        setPin("");
        if (nextAttempts >= MAX_ATTEMPTS) {
          setState("locked");
          setError(null);
        } else {
          const remaining = MAX_ATTEMPTS - nextAttempts;
          setError(
            `Incorrect PIN. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
          );
          inputRef.current?.focus();
        }
        return;
      }
      setPin("");
      setExecuting(true);
      try {
        await onVerified();
      } finally {
        setExecuting(false);
      }
      onCancel();
    } catch {
      // Verification itself failed (not a wrong PIN). Let the user retry.
      setError("Could not check your PIN. Please try again.");
      setPin("");
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-4 sm:items-center"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pin-confirm-title"
        className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 sm:p-7"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <h2
            id="pin-confirm-title"
            className="flex items-center gap-2 text-lg font-extrabold text-slate-900 dark:text-slate-100"
          >
            {state === "no-pin" || state === "locked" ? (
              <ShieldAlert
                className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300"
                aria-hidden="true"
              />
            ) : (
              <KeyRound
                className="h-5 w-5 shrink-0 text-violet-600 dark:text-violet-300"
                aria-hidden="true"
              />
            )}
            {state === "no-pin"
              ? "Set up your transaction PIN"
              : "Enter your transaction PIN"}
          </h2>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Cancel"
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {summary && state !== "no-pin" && (
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {summary}
          </p>
        )}

        {state === "checking" && (
          <p className="mt-5 flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            Checking your transaction PIN...
          </p>
        )}

        {state === "no-pin" && (
          <>
            <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              You need to set up your transaction PIN first before you can
              confirm a transfer. It only takes a moment in Security
              settings, then come back and try this transfer again.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                to={SECURITY_SETTINGS_PATH}
                className={`${primaryButtonClass} flex-1`}
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Set up transaction PIN
              </Link>
              <button
                type="button"
                onClick={onCancel}
                className={`${secondaryButtonClass} flex-1`}
              >
                Cancel
              </button>
            </div>
          </>
        )}

        {state === "load-error" && (
          <>
            <p
              role="alert"
              className="mt-4 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300"
            >
              Could not check your transaction PIN right now. Your transfer
              has not been sent.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => void checkPin()}
                className={`${primaryButtonClass} flex-1`}
              >
                Try again
              </button>
              <button
                type="button"
                onClick={onCancel}
                className={`${secondaryButtonClass} flex-1`}
              >
                Cancel
              </button>
            </div>
          </>
        )}

        {state === "locked" && (
          <>
            <p
              role="alert"
              className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800 dark:bg-amber-950 dark:text-amber-200"
            >
              Too many incorrect PIN attempts. This transfer has not been
              sent. Please try again later, or contact our customer support
              if you have forgotten your PIN.
            </p>
            <button
              type="button"
              onClick={onCancel}
              className={`${primaryButtonClass} mt-6 w-full`}
            >
              Close
            </button>
          </>
        )}

        {state === "enter" && (
          <form onSubmit={(event) => void handleSubmit(event)}>
            <div className="mt-5">
              <label htmlFor="transaction-pin" className={labelClass}>
                Transaction PIN
              </label>
              <input
                ref={inputRef}
                id="transaction-pin"
                type="password"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{4}"
                maxLength={4}
                required
                disabled={busy}
                value={pin}
                onChange={(event) =>
                  setPin(event.target.value.replace(/\D/g, "").slice(0, 4))
                }
                placeholder="4 digits"
                aria-describedby={error ? "pin-error" : undefined}
                className={`${inputClass} min-h-14 text-center text-2xl tracking-[0.6em]`}
              />
            </div>
            {error && (
              <p
                id="pin-error"
                role="alert"
                className="mt-3 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 dark:bg-rose-950 dark:text-rose-300"
              >
                {error}
              </p>
            )}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <button
                type="submit"
                disabled={busy || pin.length !== 4}
                className={`${primaryButtonClass} flex-1`}
              >
                {busy && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                {executing
                  ? "Sending..."
                  : verifying
                    ? "Checking PIN..."
                    : confirmLabel}
              </button>
              <button
                type="button"
                onClick={onCancel}
                disabled={busy}
                className={`${secondaryButtonClass} flex-1`}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
