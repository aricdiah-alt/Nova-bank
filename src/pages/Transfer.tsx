import { Pagination, usePagination } from "../components/Pagination";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  CheckCircle2,
  Download,
  Loader2,
  Printer,
  Plus,
  Trash2,
  UserRound,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import {
  sendTransactionalEmail,
  sendTransferFailedEmail,
} from "../lib/email";
import {
  TRANSFER_FAILED_PATH,
  isTransfersDisabledError,
  transfersAllowed,
} from "../lib/transferGate";
import { formatUsd } from "../lib/format";
import { downloadSlip, maskAccountNumber, printSlip, type SlipData } from "../lib/slip";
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
  SuccessBanner,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";
import PinConfirmModal from "../components/PinConfirmModal";

type DestinationMode = "own" | "external";
type Step = "form" | "review" | "success";

interface TransferResult {
  reference?: string;
  to_account_number?: string;
  amount?: number;
  new_balance?: number;
}

export default function Transfer() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [step, setStep] = useState<Step>("form");
  const [fromId, setFromId] = useState("");
  const [mode, setMode] = useState<DestinationMode>("own");
  const [toOwnId, setToOwnId] = useState("");
  const [toNumber, setToNumber] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [receiverBank, setReceiverBank] = useState("");
  const [senderName, setSenderName] = useState("");
  const [slip, setSlip] = useState<SlipData | null>(null);
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [pinOpen, setPinOpen] = useState(false);
  const [result, setResult] = useState<TransferResult | null>(null);
  const [sentAmount, setSentAmount] = useState(0);
  const [sentTo, setSentTo] = useState("");

  const [beneficiaryNotice, setBeneficiaryNotice] = useState<string | null>(
    null,
  );
  const [showAddBeneficiary, setShowAddBeneficiary] = useState(false);
  const [newNickname, setNewNickname] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [beneficiaryError, setBeneficiaryError] = useState<string | null>(
    null,
  );
  const [savingBeneficiary, setSavingBeneficiary] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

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

  // Prefill sender name from profile full name (editable).
  useEffect(() => {
    if (!user) return;
    const meta =
      typeof user.user_metadata?.full_name === "string"
        ? user.user_metadata.full_name.trim()
        : "";
    if (meta) {
      setSenderName((current) => current || meta);
      return;
    }
    let cancelled = false;
    void requireSupabase()
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        const name = (data as { full_name: string | null } | null)?.full_name?.trim();
        if (!cancelled && name) setSenderName((current) => current || name);
      });
    return () => { cancelled = true; };
  }, [user]);

  const fromAccount = useMemo(
    () => accounts.find((a) => a.id === fromId) ?? null,
    [accounts, fromId],
  );
  const otherOwnAccounts = useMemo(
    () => accounts.filter((a) => a.id !== fromId),
    [accounts, fromId],
  );
  const toOwnAccount = useMemo(
    () =>
      otherOwnAccounts.find((a) => a.id === toOwnId) ??
      otherOwnAccounts[0] ??
      null,
    [otherOwnAccounts, toOwnId],
  );

  const checkingAccount = useMemo(
    () => accounts.find((a) => a.account_type === "checking") ?? null,
    [accounts],
  );
  // Other-bank sends in USD debit the checking account (send_external).
  const sourceAccount = mode === "external" ? checkingAccount : fromAccount;
  const destinationNumber =
    mode === "own" ? (toOwnAccount?.account_number ?? "") : toNumber.trim();
  const destinationLabel =
    mode === "own" && toOwnAccount
      ? accountLabel(toOwnAccount)
      : `${recipientName.trim()} at ${receiverBank.trim()} (${maskAccountNumber(destinationNumber)})`;

  function validate(): number | null {
    if (!fromAccount) {
      setFormError("Choose the account to send from.");
      return null;
    }
    if (mode === "own" && !toOwnAccount) {
      setFormError("You need another account to transfer between your own accounts.");
      return null;
    }
    if (mode === "external") {
      if (!checkingAccount) {
        setFormError("You need a checking account to send to other banks.");
        return null;
      }
      if (!recipientName.trim()) {
        setFormError("Enter the recipient name.");
        return null;
      }
      if (!receiverBank.trim()) {
        setFormError("Enter the receiver bank name.");
        return null;
      }
      if (!senderName.trim()) {
        setFormError("Enter the sender name.");
        return null;
      }
      if (!/^[A-Za-z0-9][A-Za-z0-9 -]{3,33}$/.test(destinationNumber)) {
        setFormError("Enter a valid account number.");
        return null;
      }
    }
    const value = parseAmount(amount);
    if (value === null) {
      setFormError("Enter a valid amount, for example 100 or 100.50.");
      return null;
    }
    const balanceAccount = sourceAccount ?? fromAccount;
    if (value > Number(balanceAccount.balance)) {
      setFormError(
        `Insufficient funds. Your ${balanceAccount.account_type} balance is ${formatUsd(Number(balanceAccount.balance))}.`,
      );
      return null;
    }
    setFormError(null);
    return value;
  }

  function notifyTransferFailed(value: number) {
    sendTransferFailedEmail({
      name: senderName.trim() || undefined,
      amount: formatUsd(value),
      recipient:
        mode === "external"
          ? recipientName.trim()
          : toOwnAccount
            ? accountLabel(toOwnAccount)
            : undefined,
      receiverBank: mode === "external" ? receiverBank.trim() : undefined,
      accountNumber: destinationNumber
        ? maskAccountNumber(destinationNumber)
        : undefined,
      detail:
        mode === "own" && fromAccount
          ? `From ${accountLabel(fromAccount)} to ${destinationLabel}`
          : undefined,
    });
  }

  function goToReview() {
    if (validate() !== null) setStep("review");
  }

  // Confirm button: validate, check the admin transfer switch, then ask
  // for the transaction PIN. The transfer only runs after the PIN check.
  async function confirmTransfer() {
    const value = validate();
    if (value === null || !fromAccount) {
      setStep("form");
      return;
    }
    if (!(await transfersAllowed(user?.id))) {
      notifyTransferFailed(value);
      navigate(TRANSFER_FAILED_PATH);
      return;
    }
    setPinOpen(true);
  }

  async function executeTransfer() {
    const value = validate();
    if (value === null || !fromAccount) {
      setStep("form");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      if (mode === "external") {
        const composedDescription = [
          `From ${senderName.trim()} to ${recipientName.trim()} (${receiverBank.trim()})`,
          description.trim(),
        ]
          .filter(Boolean)
          .join(" - ");
        const { data, error: rpcError } = await requireSupabase().rpc(
          "send_external",
          {
            p_code: "USD",
            p_amount: value,
            p_bank_name: receiverBank.trim(),
            p_account_name: recipientName.trim(),
            p_account_number: destinationNumber,
            p_country: "Nigeria",
            p_description: composedDescription,
          },
        );
        if (rpcError) throw rpcError;
        const extResult = (data as TransferResult | null) ?? {};
        setResult(extResult);
        setSentAmount(value);
        setSentTo(destinationLabel);
        setSlip({
          title: "Transfer successful",
          amountText: formatUsd(value),
          rows: [
            { label: "Sender", value: senderName.trim() },
            {
              label: "From",
              value: checkingAccount
                ? accountLabel(checkingAccount)
                : "Checking account (USD)",
            },
            { label: "Recipient", value: recipientName.trim() },
            { label: "Receiver bank", value: receiverBank.trim() },
            {
              label: "Account number",
              value: maskAccountNumber(destinationNumber),
            },
            { label: "Status", value: "Successful" },
          ],
          reference: extResult.reference ?? "",
          date: new Date(),
        });
      } else {
        const { data, error: rpcError } = await requireSupabase().rpc(
          "transfer_funds",
          {
            p_from_account_id: fromAccount.id,
            p_to_account_number: destinationNumber,
            p_amount: value,
            p_description: description.trim() || null,
          },
        );
        if (rpcError) throw rpcError;
        setResult((data as TransferResult | null) ?? {});
        setSentAmount(value);
        setSentTo(destinationLabel);
        setSlip(null);
      }
      void sendTransactionalEmail("transfer_sent", {
        amount: formatUsd(value),
        detail: destinationLabel,
      });
      setStep("success");
      // Refresh balances in the background for the next transfer.
      void fetchAccounts().then(setAccounts).catch(() => undefined);
    } catch (err) {
      if (isTransfersDisabledError(err)) {
        notifyTransferFailed(value);
        navigate(TRANSFER_FAILED_PATH);
        return;
      }
      setFormError(friendlyError(err));
      setStep("form");
    } finally {
      setSubmitting(false);
    }
  }

  function resetForm() {
    setStep("form");
    setAmount("");
    setDescription("");
    setToNumber("");
    setRecipientName("");
    // Keep sender name and receiver bank for the next transfer.
    setSlip(null);
    setResult(null);
    setFormError(null);
  }

  function fillBeneficiary(beneficiary: Beneficiary) {
    setMode("external");
    setToNumber(beneficiary.account_number);
    setRecipientName(beneficiary.nickname);
    setFormError(null);
    setBeneficiaryNotice(
      `${beneficiary.nickname} selected. Enter the receiver bank and amount to continue.`,
    );
  }

  async function addBeneficiary() {
    const nickname = newNickname.trim();
    const number = newNumber.trim();
    if (!nickname) {
      setBeneficiaryError("Give this beneficiary a name.");
      return;
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{3,33}$/.test(number)) {
      setBeneficiaryError("Enter a valid account number.");
      return;
    }
    if (!user) return;
    setSavingBeneficiary(true);
    setBeneficiaryError(null);
    try {
      const { data, error: insertError } = await requireSupabase()
        .from("beneficiaries")
        .insert({ user_id: user.id, nickname, account_number: number })
        .select("*")
        .single();
      if (insertError) throw insertError;
      const saved = data as Beneficiary;
      setBeneficiaries((current) =>
        [...current, saved].sort((a, b) =>
          a.nickname.localeCompare(b.nickname),
        ),
      );
      setNewNickname("");
      setNewNumber("");
      setShowAddBeneficiary(false);
      fillBeneficiary(saved);
    } catch (err) {
      setBeneficiaryError(friendlyError(err));
    } finally {
      setSavingBeneficiary(false);
    }
  }

  async function deleteBeneficiary(beneficiary: Beneficiary) {
    setDeletingId(beneficiary.id);
    setBeneficiaryError(null);
    try {
      const { error: deleteError } = await requireSupabase()
        .from("beneficiaries")
        .delete()
        .eq("id", beneficiary.id)
        .eq("user_id", user?.id ?? "");
      if (deleteError) throw deleteError;
      setBeneficiaries((current) =>
        current.filter((b) => b.id !== beneficiary.id),
      );
      setBeneficiaryNotice(`${beneficiary.nickname} removed.`);
    } catch (err) {
      setBeneficiaryError(friendlyError(err));
    } finally {
      setDeletingId(null);
    }
  }

  const { pageItems, page, totalPages, setPage, listRef } =
    usePagination(beneficiaries);

  if (loading) {
    return (
      <div>
        <PageHeader
          title="Transfer"
          subtitle="Move money between your accounts or send to other banks."
        />
        <SkeletonRows rows={2} />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Transfer"
        subtitle="Move money between your accounts or send to other banks."
      />

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {beneficiaryNotice && step === "form" && (
        <SuccessBanner>{beneficiaryNotice}</SuccessBanner>
      )}

      {step === "success" ? (
        <section className="mt-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-7 text-center shadow-sm sm:p-9">
          <CheckCircle2 className="mx-auto h-14 w-14 text-teal-600 dark:text-teal-300" />
          <h2 className="mt-4 text-2xl font-extrabold text-slate-900 dark:text-slate-100">
            {slip ? "Transfer successful" : "Transfer complete"}
          </h2>
          <p className="mx-auto mt-2 max-w-md text-slate-600 dark:text-slate-300">
            You sent {formatUsd(sentAmount)} to {sentTo}.
            {result?.new_balance !== undefined &&
              ` Your new balance is ${formatUsd(Number(result.new_balance))}.`}
          </p>
          {result?.reference && (
            <p className="mt-3 text-xs break-all text-slate-400 dark:text-slate-500">
              Reference {result.reference}
            </p>
          )}
          {slip && (
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" onClick={() => downloadSlip(slip)} className={primaryButtonClass}>
                <Download className="h-4 w-4" /> Download transaction slip
              </button>
              <button type="button" onClick={() => printSlip(slip)} className={secondaryButtonClass}>
                <Printer className="h-4 w-4" /> Print slip
              </button>
            </div>
          )}
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={resetForm} className={primaryButtonClass}>
              <ArrowLeftRight className="h-4 w-4" /> Make another transfer
            </button>
            <Link to="/app/history" className={secondaryButtonClass}>
              View history
            </Link>
          </div>
        </section>
      ) : (
        <div className="mt-7 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <section className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm sm:p-7">
            {step === "form" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  goToReview();
                }}
              >
                <label htmlFor="from-account" className={labelClass}>
                  From account
                </label>
                <select
                  id="from-account"
                  value={fromId}
                  onChange={(e) => setFromId(e.target.value)}
                  className={inputClass}
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {accountLabel(account)} ·{" "}
                      {formatUsd(Number(account.balance))}
                    </option>
                  ))}
                </select>
                {sourceAccount && (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {mode === "external"
                      ? `Other bank sends debit your checking account. Available balance ${formatUsd(Number(sourceAccount.balance))}`
                      : `Available balance ${formatUsd(Number(sourceAccount.balance))}`}
                    {sourceAccount.status !== "active" &&
                      ` · This account is ${sourceAccount.status}`}
                  </p>
                )}

                <fieldset className="mt-6">
                  <legend className={labelClass}>Send to</legend>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Destination type">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={mode === "own"}
                      onClick={() => setMode("own")}
                      className={`inline-flex min-h-12 flex-row flex-nowrap items-center justify-center gap-2 rounded-full px-3 py-3 text-sm font-bold whitespace-nowrap shadow-sm transition sm:px-4 ${
                        mode === "own"
                          ? "nova-gradient text-white shadow-violet-600/25"
                          : "border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      My other account
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={mode === "external"}
                      onClick={() => setMode("external")}
                      className={`inline-flex min-h-12 flex-row flex-nowrap items-center justify-center gap-2 rounded-full px-3 py-3 text-sm font-bold whitespace-nowrap shadow-sm transition sm:px-4 ${
                        mode === "external"
                          ? "nova-gradient text-white shadow-violet-600/25"
                          : "border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                      }`}
                    >
                      Other banks
                    </button>
                  </div>
                </fieldset>

                {mode === "own" ? (
                  <div className="mt-5">
                    <label htmlFor="to-own-account" className={labelClass}>
                      To account
                    </label>
                    {otherOwnAccounts.length === 0 ? (
                      <p className="rounded-2xl bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-600 dark:text-slate-300">
                        No other account available. Choose "Other banks" to
                        send to another bank account.
                      </p>
                    ) : (
                      <select
                        id="to-own-account"
                        value={toOwnAccount?.id ?? ""}
                        onChange={(e) => setToOwnId(e.target.value)}
                        className={inputClass}
                      >
                        {otherOwnAccounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {accountLabel(account)} ·{" "}
                            {formatUsd(Number(account.balance))}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                ) : (
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="recipient-name" className={labelClass}>
                        Recipient name
                      </label>
                      <input
                        id="recipient-name"
                        type="text"
                        autoComplete="name"
                        required
                        placeholder="Full name of the recipient"
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="receiver-bank" className={labelClass}>
                        Receiver bank name
                      </label>
                      <input
                        id="receiver-bank"
                        type="text"
                        autoComplete="off"
                        required
                        placeholder="Receiver bank name"
                        value={receiverBank}
                        onChange={(e) => setReceiverBank(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label htmlFor="sender-name" className={labelClass}>
                        Sender name
                      </label>
                      <input
                        id="sender-name"
                        type="text"
                        autoComplete="name"
                        required
                        placeholder="Your full name"
                        value={senderName}
                        onChange={(e) => setSenderName(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                    <div>
                    <label htmlFor="to-account-number" className={labelClass}>
                      Account number
                    </label>
                    <input
                      id="to-account-number"
                      type="text"
                      autoComplete="off"
                      placeholder="Enter account number"
                      value={toNumber}
                      onChange={(e) => setToNumber(e.target.value)}
                      className={inputClass}
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Sent from your checking account. Or tap a saved
                      beneficiary on this page to fill this in.
                    </p>
                    </div>
                  </div>
                )}

                <div className="mt-5">
                  <label htmlFor="transfer-amount" className={labelClass}>
                    Amount (USD)
                  </label>
                  <input
                    id="transfer-amount"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="mt-5">
                  <label htmlFor="transfer-description" className={labelClass}>
                    Description (optional)
                  </label>
                  <input
                    id="transfer-description"
                    type="text"
                    maxLength={120}
                    placeholder="What is this for?"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={inputClass}
                  />
                </div>

                {formError && (
                  <p role="alert" className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
                    {formError}
                  </p>
                )}

                <button type="submit" className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}>
                  Review transfer
                </button>
              </form>
            ) : (
              <div>
                <h2 className="text-xl font-extrabold text-slate-900 dark:text-slate-100">
                  Review your transfer
                </h2>
                <dl className="mt-5 space-y-3 rounded-2xl bg-slate-50 dark:bg-slate-800 p-5 text-sm">
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">From</dt>
                    <dd className="font-bold text-slate-900 dark:text-slate-100">
                      {sourceAccount ? accountLabel(sourceAccount) : ""}
                    </dd>
                  </div>
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">To</dt>
                    <dd className="font-bold break-all text-slate-900 dark:text-slate-100">
                      {destinationLabel}
                    </dd>
                  </div>
                  {mode === "external" && (
                    <>
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt className="font-semibold text-slate-500 dark:text-slate-400">Recipient</dt>
                        <dd className="font-bold text-slate-900 dark:text-slate-100">{recipientName.trim()}</dd>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt className="font-semibold text-slate-500 dark:text-slate-400">Receiver bank</dt>
                        <dd className="font-bold text-slate-900 dark:text-slate-100">{receiverBank.trim()}</dd>
                      </div>
                      <div className="flex flex-wrap justify-between gap-2">
                        <dt className="font-semibold text-slate-500 dark:text-slate-400">Sender</dt>
                        <dd className="font-bold text-slate-900 dark:text-slate-100">{senderName.trim()}</dd>
                      </div>
                    </>
                  )}
                  <div className="flex flex-wrap justify-between gap-2">
                    <dt className="font-semibold text-slate-500 dark:text-slate-400">Amount</dt>
                    <dd className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                      {formatUsd(parseAmount(amount) ?? 0)}
                    </dd>
                  </div>
                  {description.trim() && (
                    <div className="flex flex-wrap justify-between gap-2">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        Description
                      </dt>
                      <dd className="max-w-full font-bold break-words text-slate-900 dark:text-slate-100">
                        {description.trim()}
                      </dd>
                    </div>
                  )}
                  {sourceAccount && (
                    <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-3">
                      <dt className="font-semibold text-slate-500 dark:text-slate-400">
                        Balance after
                      </dt>
                      <dd className="font-bold text-slate-900 dark:text-slate-100">
                        {formatUsd(
                          Number(sourceAccount.balance) -
                            (parseAmount(amount) ?? 0),
                        )}
                      </dd>
                    </div>
                  )}
                </dl>

                {formError && (
                  <p role="alert" className="mt-4 rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
                    {formError}
                  </p>
                )}

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void confirmTransfer()}
                    className={primaryButtonClass}
                  >
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {submitting ? "Sending…" : "Confirm and send"}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setStep("form")}
                    className={secondaryButtonClass}
                  >
                    Back to edit
                  </button>
                </div>
              </div>
            )}
          </section>

          <aside className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                Beneficiaries
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowAddBeneficiary((v) => !v);
                  setBeneficiaryError(null);
                }}
                aria-expanded={showAddBeneficiary}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-bold text-slate-700 dark:text-slate-300 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Plus className="h-4 w-4" /> Add
              </button>
            </div>

            {showAddBeneficiary && (
              <form
                className="mt-4 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void addBeneficiary();
                }}
              >
                <label htmlFor="beneficiary-name" className={labelClass}>
                  Name
                </label>
                <input
                  id="beneficiary-name"
                  type="text"
                  maxLength={60}
                  placeholder="For example, Mum"
                  value={newNickname}
                  onChange={(e) => setNewNickname(e.target.value)}
                  className={inputClass}
                />
                <label
                  htmlFor="beneficiary-number"
                  className={`${labelClass} mt-4`}
                >
                  Account number
                </label>
                <input
                  id="beneficiary-number"
                  type="text"
                  autoComplete="off"
                  placeholder="Enter account number"
                  value={newNumber}
                  onChange={(e) => setNewNumber(e.target.value)}
                  className={inputClass}
                />
                {beneficiaryError && (
                  <p role="alert" className="mt-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
                    {beneficiaryError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={savingBeneficiary}
                  className={`${primaryButtonClass} mt-4 w-full`}
                >
                  {savingBeneficiary && (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  )}
                  Save beneficiary
                </button>
              </form>
            )}

            {beneficiaries.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                No saved beneficiaries yet. Add one to send money faster next
                time.
              </p>
            ) : (
              <div ref={listRef} className="scroll-mt-24">
              <ul className="mt-4 space-y-2">
                {pageItems.map((beneficiary) => (
                  <li
                    key={beneficiary.id}
                    className="flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 p-2 pl-3"
                  >
                    <button
                      type="button"
                      onClick={() => fillBeneficiary(beneficiary)}
                      className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-violet-50 dark:hover:bg-violet-950"
                      aria-label={`Send to ${beneficiary.nickname}, account ${beneficiary.account_number}`}
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300">
                        <UserRound className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {beneficiary.nickname}
                        </span>
                        <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                          Account {beneficiary.account_number}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteBeneficiary(beneficiary)}
                      disabled={deletingId === beneficiary.id}
                      aria-label={`Delete beneficiary ${beneficiary.nickname}`}
                      className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full text-rose-600 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950 disabled:opacity-50"
                    >
                      {deletingId === beneficiary.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </li>
                ))}
              </ul>
              <Pagination
                page={page}
                totalPages={totalPages}
                onPageChange={setPage}
                label="Beneficiaries"
              />
              </div>
            )}
            {beneficiaryError && !showAddBeneficiary && (
              <p role="alert" className="mt-3 text-sm font-semibold text-rose-700 dark:text-rose-300">
                {beneficiaryError}
              </p>
            )}
          </aside>
        </div>
      )}

      <PinConfirmModal
        open={pinOpen}
        userId={user?.id}
        summary={`Confirm sending ${formatUsd(parseAmount(amount) ?? 0)} to ${destinationLabel} with your transaction PIN.`}
        onCancel={() => setPinOpen(false)}
        onVerified={executeTransfer}
      />
    </div>
  );
}
