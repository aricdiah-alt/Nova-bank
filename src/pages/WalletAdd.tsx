import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Loader2,
  Plus,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatWalletAmount } from "../lib/format";
import { formatTxDateTime, friendlyError, parseWalletAmount } from "../lib/banking";
import {
  CRYPTO_GROUP_CODE,
  cryptoWalletContexts,
  loadWalletData,
  walletContext,
  type WalletContext,
} from "../lib/walletData";
import { walletChips, walletGradientClass, walletIcon } from "../lib/wallets";
import type { DepositRequest } from "../lib/types";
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

/**
 * Add money page for one wallet.
 *
 * Crypto: reached from the grouped Crypto Wallet card
 * (/app/wallet/CRYPTO/add) or a direct crypto code. A dropdown box
 * lists every crypto admin has set up (BTC, USDT TRC20, USDT BEP20
 * and so on); whichever the customer selects, the deposit address
 * admin set for that crypto is shown to copy. They send their crypto,
 * enter the amount and submit, creating a pending deposit request
 * that only credits the balance when an admin approves it.
 *
 * Fiat wallets and USD: instant credit, as before.
 */
export default function WalletAdd() {
  const { code = "" } = useParams();
  const { user } = useAuth();
  const groupMode = code.toUpperCase() === CRYPTO_GROUP_CODE;
  const [wallet, setWallet] = useState<WalletContext | null>(null);
  const [cryptoOptions, setCryptoOptions] = useState<WalletContext[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState<{
    amount: number;
    reference: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [requests, setRequests] = useState<DepositRequest[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await loadWalletData();
      const cryptos = cryptoWalletContexts(data);
      setCryptoOptions(cryptos);
      const context = groupMode
        ? (cryptos[0] ?? null)
        : walletContext(data, code);
      if (!context) {
        // Group mode with no crypto set up gets its own empty state.
        setNotFound(!groupMode);
        setWallet(null);
      } else {
        setNotFound(false);
        setWallet(context);
      }
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [code, groupMode]);

  const loadRequests = useCallback(
    async (forCode?: string) => {
      const target = (forCode ?? wallet?.code ?? "").toUpperCase();
      if (!user || !target) return;
      try {
        const { data, error: queryError } = await requireSupabase()
          .from("deposit_requests")
          .select("*")
          .eq("user_id", user.id)
          .eq("currency", target)
          .order("created_at", { ascending: false })
          .limit(5);
        if (queryError) throw queryError;
        setRequests((data as DepositRequest[] | null) ?? []);
      } catch {
        // Table not set up yet; the page already explains that state.
        setRequests([]);
      }
    },
    [user, wallet?.code],
  );

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  useEffect(() => {
    if (user && wallet?.kind === "crypto") void loadRequests(wallet.code);
  }, [user, wallet?.code, wallet?.kind, loadRequests]);

  /** Switch the selected crypto: address, QR and terms follow it. */
  function selectCrypto(nextCode: string) {
    const next = cryptoOptions.find((option) => option.code === nextCode);
    if (!next) return;
    setWallet(next);
    setAmount("");
    setError(null);
    setSuccess(null);
    setPending(null);
    setCopied(false);
    setRequests([]);
  }

  async function copyAddress() {
    if (!wallet?.depositAddress) return;
    try {
      await navigator.clipboard.writeText(wallet.depositAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy failed. Long press the address to copy it manually.");
    }
  }

  async function submit() {
    if (!wallet) return;
    const value = parseWalletAmount(amount, wallet.decimals);
    if (value === null) {
      setError(
        wallet.decimals > 2
          ? "Enter a valid amount, for example 0.01."
          : "Enter a valid amount, for example 250 or 250.50.",
      );
      return;
    }
    if (value > wallet.cap) {
      setError(
        `You can add up to ${formatWalletAmount(wallet.symbol, wallet.decimals, wallet.cap)} at a time.`,
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    setPending(null);
    try {
      const supabase = requireSupabase();
      if (wallet.kind === "crypto") {
        const { data, error: rpcError } = await supabase.rpc(
          "create_deposit_request",
          { p_currency: wallet.code, p_amount: value },
        );
        if (rpcError) throw rpcError;
        const result = data as { reference?: string } | null;
        setPending({ amount: value, reference: result?.reference ?? "" });
        setAmount("");
        await loadRequests();
      } else if (wallet.isUsd) {
        if (!wallet.checkingId) throw new Error("Checking account not found.");
        const { data, error: rpcError } = await supabase.rpc(
          "simulate_deposit",
          {
            p_account_id: wallet.checkingId,
            p_amount: value,
            p_description: "Deposit",
          },
        );
        if (rpcError) throw rpcError;
        const newBalance = (data as { new_balance?: number } | null)
          ?.new_balance;
        setSuccess(
          `${formatWalletAmount(wallet.symbol, wallet.decimals, value)} added to your ${wallet.name}.${
            newBalance !== undefined
              ? ` New balance ${formatWalletAmount(wallet.symbol, wallet.decimals, Number(newBalance))}.`
              : ""
          }`,
        );
        setAmount("");
        await load();
      } else {
        const { data, error: rpcError } = await supabase.rpc(
          "add_wallet_funds",
          { p_currency: wallet.code, p_amount: value },
        );
        if (rpcError) throw rpcError;
        const newBalance = (data as { new_balance?: number } | null)
          ?.new_balance;
        setSuccess(
          `${formatWalletAmount(wallet.symbol, wallet.decimals, value)} added to your ${wallet.name}.${
            newBalance !== undefined
              ? ` New balance ${formatWalletAmount(wallet.symbol, wallet.decimals, Number(newBalance))}.`
              : ""
          }`,
        );
        setAmount("");
        await load();
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const Icon = wallet ? walletIcon(wallet.icon) : Plus;
  const isCrypto = wallet?.kind === "crypto";
  const addressMissing = isCrypto && !wallet?.depositAddress;

  return (
    <div>
      <Link
        to="/app/wallet"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-violet-700 hover:underline dark:text-violet-300"
      >
        <ArrowLeft className="h-4 w-4" /> Back to All wallet
      </Link>

      <div className="mt-2">
        <PageHeader
          title={
            isCrypto || groupMode
              ? "Add money to Crypto Wallet"
              : wallet
                ? `Add money to ${wallet.name}`
                : "Add money"
          }
          subtitle={
            isCrypto || groupMode
              ? "Select the crypto you want to add, send it to the wallet address shown for it, then submit your deposit for approval."
              : "Top up this wallet instantly."
          }
        />
      </div>

      {loadError && <ErrorBanner message={loadError} onRetry={() => void load()} />}

      {loading ? (
        <SkeletonRows rows={2} />
      ) : notFound || !wallet ? (
        <div className="mt-7 rounded-3xl border border-slate-200 bg-white p-7 text-center shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <p className="font-bold text-slate-900 dark:text-slate-100">
            {groupMode
              ? "No crypto set up yet"
              : "This wallet is not available"}
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-500 dark:text-slate-400">
            {groupMode
              ? "Nova Bank admin has not set up any crypto yet. Once a crypto like BTC or USDT is added, you can select it here and see its wallet address."
              : "It may have been switched off by Nova Bank admin. Choose another wallet from All wallet."}
          </p>
          <Link to="/app/wallet" className={`${secondaryButtonClass} mt-5`}>
            Back to All wallet
          </Link>
        </div>
      ) : (
        <>
          {isCrypto && (
            <section className="mt-7 rounded-3xl border-2 border-orange-200 bg-orange-50 p-6 shadow-sm sm:p-7 dark:border-orange-900 dark:bg-orange-950/40">
              <label
                htmlFor="select-crypto"
                className="text-base font-extrabold text-slate-900 dark:text-slate-100"
              >
                1. Select crypto
              </label>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Choose the crypto you want to add. The wallet address Nova
                Bank admin set for it will be shown below.
              </p>
              <select
                id="select-crypto"
                aria-label="Select crypto"
                className={`${inputClass} mt-4 min-h-12 text-base font-bold`}
                value={wallet.code}
                onChange={(event) => selectCrypto(event.target.value)}
              >
                {cryptoOptions.map((option) => (
                  <option key={option.code} value={option.code}>
                    {option.name} ({option.code}
                    {option.network ? ` · ${option.network}` : ""}) ·{" "}
                    {formatWalletAmount(
                      option.symbol,
                      option.decimals,
                      option.ready ? option.balance : 0,
                    )}
                  </option>
                ))}
              </select>
            </section>
          )}

          {/* Wallet summary card */}
          <article
            className={`mt-7 overflow-hidden rounded-3xl text-white shadow-lg ${walletGradientClass(wallet.gradient)}`}
          >
            <div className="p-6 sm:p-7">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/25">
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-lg font-bold">{wallet.name}</h2>
                    <p className="text-sm text-white/75">
                      {wallet.code} balance
                      {wallet.network ? ` · ${wallet.network} network` : ""}
                    </p>
                  </div>
                </div>
                {isCrypto && (
                  <span className="shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-xs font-bold ring-1 ring-white/30">
                    Crypto
                  </span>
                )}
              </div>
              <p className="mt-5 text-4xl font-extrabold tracking-tight break-words">
                {formatWalletAmount(
                  wallet.symbol,
                  wallet.decimals,
                  wallet.ready ? wallet.balance : 0,
                )}
              </p>
              {!wallet.ready && !wallet.isUsd && (
                <p className="mt-1.5 text-sm text-white/85">
                  This wallet is being set up. Please check back soon.
                </p>
              )}
            </div>
          </article>

          {success && <SuccessBanner>{success}</SuccessBanner>}

          {pending && (
            <div
              role="status"
              className="mt-5 flex gap-3 rounded-3xl border border-amber-200 bg-amber-50 p-5 dark:border-amber-900 dark:bg-amber-950/60"
            >
              <Clock className="mt-0.5 h-6 w-6 shrink-0 text-amber-600 dark:text-amber-300" />
              <div>
                <p className="font-extrabold text-amber-900 dark:text-amber-100">
                  Your payment is pending, waiting for approval. This
                  usually takes a few minutes.
                </p>
                <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">
                  {formatWalletAmount(wallet.symbol, wallet.decimals, pending.amount)}{" "}
                  will be credited to your {wallet.name} once Nova Bank
                  admin approves it.
                  {pending.reference
                    ? ` Reference ${pending.reference.slice(0, 8).toUpperCase()}.`
                    : ""}{" "}
                  You will get a notification either way.
                </p>
              </div>
            </div>
          )}

          <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            {isCrypto && (
              <>
                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  2. Send {wallet.code}
                  {wallet.network ? ` on the ${wallet.network} network` : ""}{" "}
                  to this address
                </h3>
                {addressMissing ? (
                  <p className="mt-3 rounded-2xl bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    The deposit address for this wallet is being set up.
                    Please try again soon.
                  </p>
                ) : (
                  <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(wallet.depositAddress ?? "")}`}
                      alt={`QR code for the ${wallet.name} deposit address`}
                      width={140}
                      height={140}
                      className="h-[140px] w-[140px] shrink-0 rounded-2xl border border-slate-200 bg-white p-2 dark:border-slate-700"
                      loading="lazy"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                        {wallet.name} deposit address
                        {wallet.network ? ` (${wallet.network})` : ""}
                      </p>
                      <p className="mt-2 rounded-2xl bg-slate-50 px-4 py-3 font-mono text-sm font-semibold break-all text-slate-900 dark:bg-slate-800 dark:text-slate-100">
                        {wallet.depositAddress}
                      </p>
                      <button
                        type="button"
                        onClick={() => void copyAddress()}
                        className={`${secondaryButtonClass} mt-3`}
                      >
                        {copied ? (
                          <Check className="h-4 w-4" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                        {copied ? "Address copied" : "Copy address"}
                      </button>
                      <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                        Only send {wallet.code}
                        {wallet.network
                          ? ` on the ${wallet.network} network`
                          : ""}{" "}
                        to this address. Sending on another network can lose
                        your funds.
                      </p>
                    </div>
                  </div>
                )}
                {wallet.instructions && (
                  <p className="mt-4 rounded-2xl bg-violet-50 px-4 py-3 text-sm font-medium text-violet-800 dark:bg-violet-950 dark:text-violet-200">
                    {wallet.instructions}
                  </p>
                )}
                <h3 className="mt-7 text-base font-extrabold text-slate-900 dark:text-slate-100">
                  3. Enter the amount you sent
                </h3>
              </>
            )}

            <form
              className={isCrypto ? "mt-4" : ""}
              onSubmit={(event) => {
                event.preventDefault();
                void submit();
              }}
            >
              <label htmlFor="add-amount" className={labelClass}>
                Amount ({wallet.code})
              </label>
              <input
                id="add-amount"
                inputMode="decimal"
                autoComplete="off"
                placeholder={
                  wallet.decimals === 0
                    ? "0"
                    : `0.${"0".repeat(wallet.decimals)}`
                }
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                className={inputClass}
                disabled={addressMissing}
              />
              <div className="mt-2.5 flex flex-wrap gap-2">
                {walletChips(wallet.decimals, wallet.code).map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    disabled={addressMissing}
                    onClick={() => setAmount(String(chip))}
                    aria-label={`Set amount to ${formatWalletAmount(wallet.symbol, wallet.decimals, chip)}`}
                    className="min-h-11 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:border-orange-300 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    {formatWalletAmount(wallet.symbol, wallet.decimals, chip)}
                  </button>
                ))}
              </div>

              {error && <ErrorBanner message={error} />}

              <div className="mt-6 flex flex-wrap gap-3">
                <button
                  type="submit"
                  disabled={submitting || addressMissing || !wallet.ready}
                  className={primaryButtonClass}
                >
                  {submitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  {isCrypto ? "Add, submit for approval" : "Confirm add money"}
                </button>
                <Link to="/app/wallet" className={secondaryButtonClass}>
                  Cancel
                </Link>
              </div>
              {isCrypto && !addressMissing && (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  After you click Add, your payment stays pending until Nova
                  Bank admin approves it. This usually takes a few minutes.
                </p>
              )}
            </form>
          </section>

          {isCrypto && requests.length > 0 && (
            <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                Your recent {wallet.code} deposits
              </h3>
              <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                {requests.map((request) => (
                  <li
                    key={request.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3.5"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatWalletAmount(
                          wallet.symbol,
                          wallet.decimals,
                          Number(request.amount),
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatTxDateTime(request.created_at)} · Reference{" "}
                        {request.reference.slice(0, 8).toUpperCase()}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-extrabold capitalize ${
                        request.status === "approved"
                          ? "bg-green-50 text-green-700 dark:bg-green-950 dark:text-green-300"
                          : request.status === "rejected"
                            ? "bg-rose-50 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                            : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                      }`}
                    >
                      {request.status === "pending"
                        ? "Pending approval"
                        : request.status}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
