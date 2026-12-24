import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  Layers,
  Loader2,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import {
  TRANSFER_FAILED_PATH,
  isTransfersDisabledError,
  transfersAllowed,
} from "../lib/transferGate";
import { formatUsd } from "../lib/format";
import {
  accountLabel,
  fetchAccounts,
  friendlyError,
  parseAmount,
} from "../lib/banking";
import type { Account, Beneficiary } from "../lib/types";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";
import PinConfirmModal from "../components/PinConfirmModal";

const MAX_ROWS = 10;

interface Row {
  id: number;
  accountNumber: string;
  amount: string;
  description: string;
  saveBeneficiary: boolean;
  nickname: string;
}

type RowStatus = "pending" | "sending" | "done" | "failed";

interface RowResult {
  status: RowStatus;
  reference?: string;
  error?: string;
}

let nextRowId = 1;
function emptyRow(): Row {
  return {
    id: nextRowId++,
    accountNumber: "",
    amount: "",
    description: "",
    saveBeneficiary: false,
    nickname: "",
  };
}

export default function BulkPayment() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [fromId, setFromId] = useState("");
  const [rows, setRows] = useState<Row[]>(() => [emptyRow(), emptyRow()]);
  const [step, setStep] = useState<"form" | "review" | "results">("form");
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [results, setResults] = useState<Record<number, RowResult>>({});
  const [finalBalance, setFinalBalance] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [accts, benRes] = await Promise.all([
        fetchAccounts(),
        requireSupabase()
          .from("beneficiaries")
          .select("*")
          .eq("user_id", user?.id ?? "")
          .order("nickname"),
      ]);
      if (benRes.error) throw benRes.error;
      setAccounts(accts);
      setBeneficiaries((benRes.data as Beneficiary[] | null) ?? []);
      setFromId((current) =>
        accts.some((a) => a.id === current) ? current : (accts[0]?.id ?? ""),
      );
    } catch (err) {
      setError(`Could not load your accounts. ${friendlyError(err)}`);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  const fromAccount = accounts.find((a) => a.id === fromId) ?? null;
  const balance = fromAccount ? Number(fromAccount.balance) : 0;

  const parsedRows = useMemo(
    () =>
      rows.map((row) => ({
        row,
        amount: parseAmount(row.amount),
        number: row.accountNumber.replace(/\s/g, ""),
      })),
    [rows],
  );
  const total = parsedRows.reduce((sum, r) => sum + (r.amount ?? 0), 0);
  const validCount = parsedRows.filter(
    (r) => r.amount !== null && /^\d{6,20}$/.test(r.number),
  ).length;

  function updateRow(id: number, patch: Partial<Row>) {
    setRows((current) =>
      current.map((row) => (row.id === id ? { ...row, ...patch } : row)),
    );
  }

  function validate(): string | null {
    if (!fromAccount) return "Choose the account to pay from.";
    if (fromAccount.status !== "active") {
      return `Your ${fromAccount.account_type} account is ${fromAccount.status}, so payments cannot be sent from it right now.`;
    }
    for (let i = 0; i < parsedRows.length; i++) {
      const { row, amount, number } = parsedRows[i];
      const label = `Recipient ${i + 1}`;
      if (!/^\d{6,20}$/.test(number)) {
        return `${label}: enter a valid Nova Bank account number (digits only).`;
      }
      if (number === fromAccount.account_number) {
        return `${label}: you cannot pay your own account in a bulk payment.`;
      }
      if (amount === null) {
        return `${label}: enter a valid amount greater than zero.`;
      }
      if (row.saveBeneficiary && !row.nickname.trim()) {
        return `${label}: add a name to save this beneficiary, or untick save.`;
      }
    }
    if (total > balance) {
      return `The total ${formatUsd(total)} is more than your balance of ${formatUsd(balance)}.`;
    }
    return null;
  }

  function goToReview() {
    const problem = validate();
    if (problem) {
      setFormError(problem);
      return;
    }
    setFormError(null);
    setStep("review");
  }

  // Confirm button: check the admin transfer switch, then ask for the
  // transaction PIN. Payments only run after the PIN check.
  async function sendAll() {
    if (!fromAccount || sending) return;
    if (!(await transfersAllowed(user?.id))) {
      navigate(TRANSFER_FAILED_PATH);
      return;
    }
    setPinOpen(true);
  }

  async function executeSendAll() {
    if (!fromAccount || sending) return;
    setSending(true);
    setStep("results");
    const initial: Record<number, RowResult> = {};
    for (const { row } of parsedRows) initial[row.id] = { status: "pending" };
    setResults(initial);

    let lastBalance: number | null = null;
    // Sequential on purpose: each payment is its own transfer, so one
    // failure never blocks or rolls back the others.
    for (const { row, amount, number } of parsedRows) {
      setResults((current) => ({
        ...current,
        [row.id]: { status: "sending" },
      }));
      try {
        const { data, error: rpcError } = await requireSupabase().rpc(
          "transfer_funds",
          {
            p_from_account_id: fromAccount.id,
            p_to_account_number: number,
            p_amount: amount,
            p_description: row.description.trim() || "Bulk payment",
          },
        );
        if (rpcError) throw rpcError;
        const payload = data as {
          new_balance?: number;
          reference?: string;
        } | null;
        if (payload?.new_balance !== undefined) {
          lastBalance = Number(payload.new_balance);
        }
        setResults((current) => ({
          ...current,
          [row.id]: { status: "done", reference: payload?.reference },
        }));

        if (row.saveBeneficiary && user) {
          const { data: saved } = await requireSupabase()
            .from("beneficiaries")
            .insert({
              user_id: user.id,
              nickname: row.nickname.trim(),
              account_number: number,
            })
            .select("*")
            .single();
          if (saved) {
            setBeneficiaries((current) =>
              [...current, saved as Beneficiary].sort((a, b) =>
                a.nickname.localeCompare(b.nickname),
              ),
            );
          }
        }
      } catch (err) {
        if (isTransfersDisabledError(err)) {
          navigate(TRANSFER_FAILED_PATH);
          return;
        }
        setResults((current) => ({
          ...current,
          [row.id]: { status: "failed", error: friendlyError(err) },
        }));
      }
    }
    setFinalBalance(lastBalance);
    setSending(false);
    await load();
  }

  function reset() {
    setRows([emptyRow(), emptyRow()]);
    setResults({});
    setFinalBalance(null);
    setFormError(null);
    setStep("form");
  }

  const doneCount = Object.values(results).filter(
    (r) => r.status === "done",
  ).length;
  const failedCount = Object.values(results).filter(
    (r) => r.status === "failed",
  ).length;

  return (
    <div>
      <PageHeader
        title="Bulk payment"
        subtitle="Pay several Nova Bank accounts in one go. Each payment is sent separately, so one problem never blocks the rest."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : accounts.length === 0 && !error ? (
        <div className="mt-7 rounded-3xl border border-dashed border-violet-300 dark:border-violet-700 bg-white dark:bg-slate-900 p-7 text-slate-600 dark:text-slate-300 shadow-sm">
          No accounts found yet. Accounts are created automatically at
          sign-up.
        </div>
      ) : step === "results" ? (
        <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
          <h2 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 dark:text-slate-100">
            {sending ? (
              <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-300" />
            ) : (
              <Layers className="h-5 w-5 text-violet-600 dark:text-violet-300" />
            )}
            {sending
              ? "Sending payments"
              : `${doneCount} of ${rows.length} payments sent`}
          </h2>
          {!sending && failedCount > 0 && (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {failedCount} payment{failedCount === 1 ? "" : "s"} could not be
              sent. The successful payments below have already landed and will
              not be reversed. Check the reason on each failed row and retry
              those separately.
            </p>
          )}
          {finalBalance !== null && !sending && (
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              New balance on your {fromAccount?.account_type} account:{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatUsd(finalBalance)}
              </strong>
            </p>
          )}
          <ul className="mt-5 divide-y divide-slate-100 dark:divide-slate-800">
            {parsedRows.map(({ row, amount, number }, index) => {
              const result = results[row.id] ?? { status: "pending" as const };
              return (
                <li
                  key={row.id}
                  className="flex items-start justify-between gap-3 py-3.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      Recipient {index + 1} · Account {number}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {result.status === "done" &&
                        `Sent${result.reference ? ` · Ref ${result.reference}` : ""}`}
                      {result.status === "failed" &&
                        (result.error ?? "Payment failed.")}
                      {result.status === "sending" && "Sending now"}
                      {result.status === "pending" && "Waiting"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-extrabold text-slate-900 dark:text-slate-100">
                      {amount !== null ? formatUsd(amount) : row.amount}
                    </span>
                    {result.status === "done" && (
                      <CheckCircle2 className="h-5 w-5 text-teal-600 dark:text-teal-300" />
                    )}
                    {result.status === "failed" && (
                      <XCircle className="h-5 w-5 text-rose-600 dark:text-rose-300" />
                    )}
                    {(result.status === "sending" ||
                      result.status === "pending") && (
                      <Loader2 className="h-5 w-5 animate-spin text-violet-600 dark:text-violet-300" />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {!sending && (
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={reset}
                className={primaryButtonClass}
              >
                <Layers className="h-4 w-4 shrink-0" /> New bulk payment
              </button>
              <Link to="/app/transactions" className={secondaryButtonClass}>
                View transactions
              </Link>
            </div>
          )}
        </section>
      ) : (
        <form
          className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7"
          onSubmit={(e) => {
            e.preventDefault();
            if (step === "form") goToReview();
            else void sendAll();
          }}
        >
          <label htmlFor="bulk-from" className={labelClass}>
            Pay from account
          </label>
          <select
            id="bulk-from"
            value={fromId}
            disabled={step === "review"}
            onChange={(e) => setFromId(e.target.value)}
            className={inputClass}
          >
            {accounts.map((acct) => (
              <option key={acct.id} value={acct.id}>
                {accountLabel(acct)} · {formatUsd(Number(acct.balance))}
                {acct.status !== "active" ? ` (${acct.status})` : ""}
              </option>
            ))}
          </select>

          {step === "form" ? (
            <>
              <div className="mt-6 space-y-4">
                {rows.map((row, index) => (
                  <fieldset
                    key={row.id}
                    className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                  >
                    <legend className="sr-only">
                      Recipient {index + 1}
                    </legend>
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-extrabold text-slate-900 dark:text-slate-100">
                        Recipient {index + 1}
                      </p>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setRows((current) =>
                              current.filter((r) => r.id !== row.id),
                            )
                          }
                          aria-label={`Remove recipient ${index + 1}`}
                          className="flex h-11 w-11 items-center justify-center rounded-full text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950 focus:outline-none focus:ring-2 focus:ring-rose-200"
                        >
                          <Trash2 className="h-5 w-5" />
                        </button>
                      )}
                    </div>

                    {beneficiaries.length > 0 && (
                      <div className="mt-2">
                        <label
                          htmlFor={`bulk-beneficiary-${row.id}`}
                          className={labelClass}
                        >
                          Saved beneficiary (optional)
                        </label>
                        <select
                          id={`bulk-beneficiary-${row.id}`}
                          value=""
                          onChange={(e) => {
                            const picked = beneficiaries.find(
                              (b) => b.id === e.target.value,
                            );
                            if (picked) {
                              updateRow(row.id, {
                                accountNumber: picked.account_number,
                              });
                            }
                          }}
                          className={inputClass}
                        >
                          <option value="">Choose a saved beneficiary</option>
                          {beneficiaries.map((b) => (
                            <option key={b.id} value={b.id}>
                              {b.nickname} · {b.account_number}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`bulk-number-${row.id}`}
                          className={labelClass}
                        >
                          Account number
                        </label>
                        <input
                          id={`bulk-number-${row.id}`}
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="10 digit account number"
                          value={row.accountNumber}
                          onChange={(e) =>
                            updateRow(row.id, {
                              accountNumber: e.target.value,
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`bulk-amount-${row.id}`}
                          className={labelClass}
                        >
                          Amount (USD)
                        </label>
                        <input
                          id={`bulk-amount-${row.id}`}
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="0.00"
                          value={row.amount}
                          onChange={(e) =>
                            updateRow(row.id, { amount: e.target.value })
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      <label
                        htmlFor={`bulk-desc-${row.id}`}
                        className={labelClass}
                      >
                        Description (optional)
                      </label>
                      <input
                        id={`bulk-desc-${row.id}`}
                        autoComplete="off"
                        placeholder="What is this payment for?"
                        value={row.description}
                        onChange={(e) =>
                          updateRow(row.id, { description: e.target.value })
                        }
                        className={inputClass}
                      />
                    </div>

                    <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                      <input
                        type="checkbox"
                        checked={row.saveBeneficiary}
                        onChange={(e) =>
                          updateRow(row.id, {
                            saveBeneficiary: e.target.checked,
                          })
                        }
                        className="h-5 w-5 rounded accent-violet-600"
                      />
                      Save as beneficiary
                    </label>
                    {row.saveBeneficiary && (
                      <div>
                        <label
                          htmlFor={`bulk-nickname-${row.id}`}
                          className={labelClass}
                        >
                          Beneficiary name
                        </label>
                        <input
                          id={`bulk-nickname-${row.id}`}
                          autoComplete="off"
                          placeholder="e.g. Adaeze"
                          value={row.nickname}
                          onChange={(e) =>
                            updateRow(row.id, { nickname: e.target.value })
                          }
                          className={inputClass}
                        />
                      </div>
                    )}
                  </fieldset>
                ))}
              </div>

              {rows.length < MAX_ROWS && (
                <button
                  type="button"
                  onClick={() =>
                    setRows((current) => [...current, emptyRow()])
                  }
                  className={`${secondaryButtonClass} mt-4`}
                >
                  <Plus className="h-4 w-4 shrink-0" /> Add recipient (
                  {rows.length}/{MAX_ROWS})
                </button>
              )}
            </>
          ) : (
            <div className="mt-6">
              <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
                Review {rows.length} payment{rows.length === 1 ? "" : "s"}
              </h2>
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {parsedRows.map(({ row, amount, number }, index) => (
                  <li
                    key={row.id}
                    className="flex items-start justify-between gap-3 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Recipient {index + 1} · Account {number}
                      </p>
                      {row.description.trim() && (
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {row.description.trim()}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-extrabold text-slate-900 dark:text-slate-100">
                      {amount !== null ? formatUsd(amount) : ""}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                Payments are sent one by one. If one fails, the others still
                go through and you will see exactly which ones landed.
              </p>
            </div>
          )}

          <div className="mt-6 rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
            <p>
              Total for {validCount} valid recipient
              {validCount === 1 ? "" : "s"}:{" "}
              <strong className="text-slate-900 dark:text-slate-100">
                {formatUsd(total)}
              </strong>
            </p>
            <p className="mt-1">
              Balance after:{" "}
              <strong
                className={
                  total > balance
                    ? "text-rose-700 dark:text-rose-300"
                    : "text-slate-900 dark:text-slate-100"
                }
              >
                {formatUsd(balance - total)}
              </strong>
              {total > balance &&
                ` (more than your ${formatUsd(balance)} balance)`}
            </p>
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-4 text-sm font-semibold text-rose-700 dark:text-rose-300"
            >
              {formError}
            </p>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            {step === "form" ? (
              <button type="submit" className={primaryButtonClass}>
                <Layers className="h-4 w-4 shrink-0" /> Review payments
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  disabled={sending}
                  className={primaryButtonClass}
                >
                  {sending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Send {rows.length} payment{rows.length === 1 ? "" : "s"} ·{" "}
                  {formatUsd(total)}
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setStep("form")}
                  className={secondaryButtonClass}
                >
                  Back to edit
                </button>
              </>
            )}
          </div>
        </form>
      )}

      <PinConfirmModal
        open={pinOpen}
        userId={user?.id}
        confirmLabel="Confirm payments"
        summary={`Confirm sending ${rows.length} payment${rows.length === 1 ? "" : "s"} totalling ${formatUsd(total)} with your transaction PIN.`}
        onCancel={() => setPinOpen(false)}
        onVerified={executeSendAll}
      />
    </div>
  );
}
