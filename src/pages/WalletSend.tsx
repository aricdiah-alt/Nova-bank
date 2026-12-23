import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowLeftRight,
  Building2,
  CheckCircle2,
  Download,
  Landmark,
  Loader2,
  Printer,
  RefreshCw,
  Send,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import { formatUsd, formatWalletAmount } from "../lib/format";
import { friendlyError, parseWalletAmount } from "../lib/banking";
import {
  CRYPTO_GROUP_CODE,
  allWalletContexts,
  cryptoWalletContexts,
  loadWalletData,
  walletContext,
  type WalletContext,
  type WalletData,
} from "../lib/walletData";
import { walletGradientClass, walletIcon } from "../lib/wallets";
import {
  baseCode,
  conversionRate,
  fetchRates,
  formatRate,
  type RateTable,
} from "../lib/rates";
import { downloadSlip, maskAccountNumber, printSlip, type SlipData } from "../lib/slip";
import {
  ErrorBanner,
  PageHeader,
  SkeletonRows,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

type SendMode = "convert" | "nova" | "external";

interface SendSuccess {
  title: string;
  message: string;
  reference: string;
  slip: SlipData;
}

/**
 * Send money page for one wallet. From the grouped Crypto Wallet card
 * (/app/wallet/CRYPTO/send) or a direct crypto code, a dropdown first
 * selects which crypto to send from. Then three choices:
 *  - To my other account: convert to another of your wallets or USD
 *    checking at the live rate shown.
 *  - To a Nova Bank customer: by email, or by account number for USD.
 *  - To other banks: bank details form, then a branded transaction slip
 *    to download or print.
 */
export default function WalletSend() {
  const { code = "" } = useParams();
  const { user } = useAuth();
  const groupMode = code.toUpperCase() === CRYPTO_GROUP_CODE;
  const [wallet, setWallet] = useState<WalletContext | null>(null);
  const [cryptoOptions, setCryptoOptions] = useState<WalletContext[]>([]);
  const [walletData, setWalletData] = useState<WalletData | null>(null);
  const [destinations, setDestinations] = useState<WalletContext[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [mode, setMode] = useState<SendMode>("convert");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState<SendSuccess | null>(null);

  // Convert
  const [destCode, setDestCode] = useState("");
  const [rates, setRates] = useState<RateTable | null>(null);
  const [ratesLoading, setRatesLoading] = useState(false);

  // Nova Bank customer
  const [recipient, setRecipient] = useState("");
  const [description, setDescription] = useState("");

  // Other banks
  const [bankName, setBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [country, setCountry] = useState("");

  const load = useCallback(
    async (preferredCode?: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const data = await loadWalletData();
        setWalletData(data);
        const cryptos = cryptoWalletContexts(data);
        setCryptoOptions(cryptos);
        const context = preferredCode
          ? walletContext(data, preferredCode)
          : groupMode
            ? (cryptos[0] ?? null)
            : walletContext(data, code);
        if (!context) {
          setNotFound(!groupMode);
          setWallet(null);
          setDestinations([]);
        } else {
          setNotFound(false);
          setWallet(context);
          const others = allWalletContexts(data).filter(
            (item) => item.code !== context.code,
          );
          setDestinations(others);
          setDestCode((current) =>
            others.some((item) => item.code === current)
              ? current
              : (others[0]?.code ?? ""),
          );
        }
      } catch (err) {
        setLoadError(friendlyError(err));
      } finally {
        setLoading(false);
      }
    },
    [code, groupMode],
  );

  const loadRates = useCallback(async () => {
    setRatesLoading(true);
    try {
      const codes = [
        wallet?.code ?? code,
        ...destinations.map((item) => item.code),
      ];
      setRates(await fetchRates(codes));
    } finally {
      setRatesLoading(false);
    }
  }, [code, destinations, wallet?.code]);

  useEffect(() => {
    if (user) void load();
  }, [user, load]);

  useEffect(() => {
    if (wallet && destinations.length > 0) void loadRates();
  }, [wallet, destinations.length, loadRates]);

  const destination = useMemo(
    () => destinations.find((item) => item.code === destCode) ?? null,
    [destinations, destCode],
  );

  const rate = useMemo(
    () =>
      wallet && destination
        ? conversionRate(rates, wallet.code, destination.code)
        : null,
    [rates, wallet, destination],
  );

  const parsedAmount = wallet
    ? parseWalletAmount(amount, wallet.decimals)
    : null;

  const convertedAmount =
    parsedAmount !== null && rate !== null && destination
      ? Math.round(parsedAmount * rate * 10 ** destination.decimals) /
        10 ** destination.decimals
      : null;

  const usdValue =
    parsedAmount !== null && rates
      ? parsedAmount * (rates.usdPerUnit[baseCode(wallet?.code ?? code)] ?? 0)
      : null;

  function switchMode(next: SendMode) {
    setMode(next);
    setError(null);
    setSuccess(null);
  }

  /** Switch which crypto to send from; all three tabs follow it. */
  function selectCryptoSource(nextCode: string) {
    const next = cryptoOptions.find((option) => option.code === nextCode);
    if (!next || !walletData) return;
    setWallet(next);
    const others = allWalletContexts(walletData).filter(
      (item) => item.code !== next.code,
    );
    setDestinations(others);
    setDestCode((current) =>
      others.some((item) => item.code === current)
        ? current
        : (others[0]?.code ?? ""),
    );
    setAmount("");
    setError(null);
    setSuccess(null);
  }

  function validateAmount(): number | null {
    if (!wallet) return null;
    const value = parseWalletAmount(amount, wallet.decimals);
    if (value === null) {
      setError(
        wallet.decimals > 2
          ? "Enter a valid amount, for example 0.01."
          : "Enter a valid amount, for example 250 or 250.50.",
      );
      return null;
    }
    if (value > wallet.balance) {
      setError(
        `Insufficient funds. Your ${wallet.name} balance is ${formatWalletAmount(wallet.symbol, wallet.decimals, wallet.balance)}.`,
      );
      return null;
    }
    return value;
  }

  async function submitConvert() {
    if (!wallet || !destination) return;
    const value = validateAmount();
    if (value === null) return;
    if (rate === null || convertedAmount === null || convertedAmount <= 0) {
      setError(
        "A conversion rate is not available for these wallets right now. Try refreshing the rate.",
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "convert_wallet_funds",
        {
          p_from_code: wallet.code,
          p_to_code: destination.code,
          p_from_amount: value,
          p_rate: rate,
          p_to_amount: convertedAmount,
        },
      );
      if (rpcError) throw rpcError;
      const result = data as {
        reference?: string;
        from_balance?: number;
        to_balance?: number;
      } | null;
      const reference = result?.reference ?? "";
      setSuccess({
        title: "Conversion successful",
        message: `You converted ${formatWalletAmount(wallet.symbol, wallet.decimals, value)} to ${formatWalletAmount(destination.symbol, destination.decimals, convertedAmount)} in your ${destination.name}. Reference ${reference.slice(0, 8).toUpperCase()}.`,
        reference,
        slip: {
          title: "Conversion successful",
          amountText: formatWalletAmount(
            destination.symbol,
            destination.decimals,
            convertedAmount,
          ),
          rows: [
            { label: "From", value: `${wallet.name} (${wallet.code})` },
            {
              label: "Amount sent",
              value: formatWalletAmount(wallet.symbol, wallet.decimals, value),
            },
            { label: "To", value: `${destination.name} (${destination.code})` },
            {
              label: "Rate",
              value: `1 ${wallet.code} = ${formatRate(rate)} ${destination.code}`,
            },
            { label: "Status", value: "Successful" },
          ],
          reference,
          date: new Date(),
        },
      });
      setAmount("");
      await load(wallet.code);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitNova() {
    if (!wallet) return;
    const value = validateAmount();
    if (value === null) return;
    if (!recipient.trim()) {
      setError(
        wallet.isUsd
          ? "Enter the recipient account number."
          : "Enter the recipient email address.",
      );
      return;
    }
    if (!wallet.isUsd && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient.trim())) {
      setError("Enter a valid email address.");
      return;
    }
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const supabase = requireSupabase();
      let reference = "";
      let newBalance: number | undefined;
      if (wallet.isUsd) {
        if (!wallet.checkingId) throw new Error("Checking account not found.");
        const { data, error: rpcError } = await supabase.rpc(
          "transfer_funds",
          {
            p_from_account_id: wallet.checkingId,
            p_to_account_number: recipient.trim(),
            p_amount: value,
            p_description: description.trim() || null,
          },
        );
        if (rpcError) throw rpcError;
        const result = data as {
          reference?: string;
          new_balance?: number;
        } | null;
        reference = result?.reference ?? "";
        newBalance = result?.new_balance;
      } else {
        const { data, error: rpcError } = await supabase.rpc(
          "send_wallet_funds",
          {
            p_currency: wallet.code,
            p_recipient_email: recipient.trim(),
            p_amount: value,
            p_description: description.trim() || null,
          },
        );
        if (rpcError) throw rpcError;
        const result = data as {
          reference?: string;
          new_balance?: number;
        } | null;
        reference = result?.reference ?? "";
        newBalance = result?.new_balance;
      }
      setSuccess({
        title: "Transfer successful",
        message: `${formatWalletAmount(wallet.symbol, wallet.decimals, value)} sent from your ${wallet.name} to ${recipient.trim()}. Reference ${reference.slice(0, 8).toUpperCase()}.${
          newBalance !== undefined
            ? ` New balance ${formatWalletAmount(wallet.symbol, wallet.decimals, Number(newBalance))}.`
            : ""
        }`,
        reference,
        slip: {
          title: "Transfer successful",
          amountText: formatWalletAmount(wallet.symbol, wallet.decimals, value),
          rows: [
            { label: "From", value: `${wallet.name} (${wallet.code})` },
            { label: "To", value: recipient.trim() },
            { label: "Bank", value: "Nova Bank" },
            { label: "Status", value: "Successful" },
          ],
          reference,
          date: new Date(),
        },
      });
      setAmount("");
      setRecipient("");
      setDescription("");
      await load(wallet.code);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitExternal() {
    if (!wallet) return;
    const value = validateAmount();
    if (value === null) return;
    if (!bankName.trim()) return setError("Enter the bank name.");
    if (!accountName.trim()) return setError("Enter the account holder name.");
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]{3,33}$/.test(accountNumber.trim())) {
      return setError("Enter a valid account number.");
    }
    if (!country.trim()) return setError("Enter the country.");
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const { data, error: rpcError } = await requireSupabase().rpc(
        "send_external",
        {
          p_code: wallet.code,
          p_amount: value,
          p_bank_name: bankName.trim(),
          p_account_name: accountName.trim(),
          p_account_number: accountNumber.trim(),
          p_country: country.trim(),
          p_description: description.trim() || null,
        },
      );
      if (rpcError) throw rpcError;
      const result = data as {
        reference?: string;
        new_balance?: number;
      } | null;
      const reference = result?.reference ?? "";
      setSuccess({
        title: "Transfer successful",
        message: `${formatWalletAmount(wallet.symbol, wallet.decimals, value)} sent to ${accountName.trim()} at ${bankName.trim()}, account ${maskAccountNumber(accountNumber.trim())}. Reference ${reference.slice(0, 8).toUpperCase()}.${
          result?.new_balance !== undefined
            ? ` New ${wallet.name} balance ${formatWalletAmount(wallet.symbol, wallet.decimals, Number(result.new_balance))}.`
            : ""
        } Download your transaction slip below.`,
        reference,
        slip: {
          title: "Transfer successful",
          amountText: formatWalletAmount(wallet.symbol, wallet.decimals, value),
          rows: [
            { label: "From", value: `${wallet.name} (${wallet.code})` },
            { label: "Recipient", value: accountName.trim() },
            { label: "Bank", value: bankName.trim() },
            { label: "Account number", value: maskAccountNumber(accountNumber.trim()) },
            { label: "Country", value: country.trim() },
            { label: "Status", value: "Successful" },
          ],
          reference,
          date: new Date(),
        },
      });
      setAmount("");
      setDescription("");
      await load(wallet.code);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setSubmitting(false);
    }
  }

  const Icon = wallet ? walletIcon(wallet.icon) : Send;

  const modeTabs: { key: SendMode; label: string; icon: typeof Send }[] = [
    { key: "convert", label: "To my other account", icon: ArrowLeftRight },
    { key: "nova", label: "Nova Bank customer", icon: Landmark },
    { key: "external", label: "To other banks", icon: Building2 },
  ];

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
            wallet?.kind === "crypto" || groupMode
              ? "Send money from Crypto Wallet"
              : wallet
                ? `Send money from ${wallet.name}`
                : "Send money"
          }
          subtitle={
            wallet?.kind === "crypto" || groupMode
              ? "Select the crypto you want to send from, then convert to your other account, send to a Nova Bank customer, or transfer to another bank."
              : "Convert to your other account, send to a Nova Bank customer, or transfer to another bank."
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
              ? "Nova Bank admin has not set up any crypto yet. Once a crypto like BTC or USDT is added, you can select it here and send from it."
              : "It may have been switched off by Nova Bank admin. Choose another wallet from All wallet."}
          </p>
          <Link to="/app/wallet" className={`${secondaryButtonClass} mt-5`}>
            Back to All wallet
          </Link>
        </div>
      ) : (
        <>
          {wallet.kind === "crypto" && (
            <section className="mt-7 rounded-3xl border-2 border-orange-200 bg-orange-50 p-6 shadow-sm sm:p-7 dark:border-orange-900 dark:bg-orange-950/40">
              <label
                htmlFor="select-crypto-source"
                className="text-base font-extrabold text-slate-900 dark:text-slate-100"
              >
                Select crypto to send from
              </label>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                Choose which of your cryptos this send comes from. Your
                balance for each one is shown in the list.
              </p>
              <select
                id="select-crypto-source"
                aria-label="Select crypto to send from"
                className={`${inputClass} mt-4 min-h-12 text-base font-bold`}
                value={wallet.code}
                onChange={(event) => selectCryptoSource(event.target.value)}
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
                {wallet.kind === "crypto" && (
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
              {wallet.reference && (
                <p className="mt-2 font-mono text-xs font-semibold break-all text-white/80">
                  {wallet.reference}
                </p>
              )}
              {!wallet.ready && !wallet.isUsd && (
                <p className="mt-1.5 text-sm text-white/85">
                  This wallet is being set up. Please check back soon.
                </p>
              )}
            </div>
          </article>

          {success && (
            <div
              role="status"
              className="mt-6 rounded-3xl border border-teal-200 bg-teal-50 p-6 dark:border-teal-900 dark:bg-teal-950/60"
            >
              <div className="flex gap-3">
                <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-teal-600 dark:text-teal-300" />
                <div className="min-w-0">
                  <p className="text-lg font-extrabold text-teal-900 dark:text-teal-100">
                    {success.title}
                  </p>
                  <p className="mt-1 text-sm font-medium text-teal-800 dark:text-teal-200">
                    {success.message}
                  </p>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => downloadSlip(success.slip)}
                  className={primaryButtonClass}
                >
                  <Download className="h-4 w-4" /> Download transaction slip
                </button>
                <button
                  type="button"
                  onClick={() => printSlip(success.slip)}
                  className={secondaryButtonClass}
                >
                  <Printer className="h-4 w-4" /> Print slip
                </button>
                <Link to="/app/wallet" className={secondaryButtonClass}>
                  Back to All wallet
                </Link>
              </div>
            </div>
          )}

          <div
            role="tablist"
            aria-label="Send money options"
            className="mt-6 grid grid-cols-1 gap-2 sm:grid-cols-3"
          >
            {modeTabs.map((tab) => {
              const TabIcon = tab.icon;
              const active = mode === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => switchMode(tab.key)}
                  className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-bold transition ${
                    active
                      ? "bg-orange-500 text-white shadow-lg shadow-orange-500/25"
                      : "border border-slate-200 bg-white text-slate-700 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  }`}
                >
                  <TabIcon className="h-4 w-4 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <section className="mt-5 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7 dark:border-slate-800 dark:bg-slate-900">
            {mode === "convert" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitConvert();
                }}
              >
                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  Convert to my other account
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Exchange {wallet.code} into another of your wallets at the
                  current rate.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="convert-destination" className={labelClass}>
                      Destination account
                    </label>
                    <select
                      id="convert-destination"
                      className={inputClass}
                      value={destCode}
                      onChange={(event) => setDestCode(event.target.value)}
                    >
                      {destinations.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.name} ({item.code}) ·{" "}
                          {formatWalletAmount(item.symbol, item.decimals, item.balance)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="convert-amount" className={labelClass}>
                      Amount to convert ({wallet.code})
                    </label>
                    <input
                      id="convert-amount"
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
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Available{" "}
                      {formatWalletAmount(wallet.symbol, wallet.decimals, wallet.balance)}
                      {usdValue !== null && usdValue > 0
                        ? ` · about ${formatUsd(usdValue)}`
                        : ""}
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-2xl bg-slate-50 p-4 dark:bg-slate-800">
                  {ratesLoading && !rates ? (
                    <p className="flex items-center gap-2 text-sm font-semibold text-slate-600 dark:text-slate-300">
                      <Loader2 className="h-4 w-4 animate-spin" /> Getting the
                      current rate...
                    </p>
                  ) : destination && rate !== null ? (
                    <>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        1 {wallet.code} = {formatRate(rate)} {destination.code}
                      </p>
                      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                        {parsedAmount !== null && convertedAmount !== null
                          ? `You send ${formatWalletAmount(wallet.symbol, wallet.decimals, parsedAmount)} and receive ${formatWalletAmount(destination.symbol, destination.decimals, convertedAmount)} in your ${destination.name}.`
                          : "Enter an amount to see exactly what you will receive."}
                      </p>
                      <p className="mt-2 text-xs text-slate-400 dark:text-slate-500">
                        {rates?.live ? "Live rate" : "Indicative rate"} ·{" "}
                        {rates?.source}
                        {rates
                          ? ` · ${rates.fetchedAt.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}`
                          : ""}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">
                      A rate is not available for this pair right now.
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => void loadRates()}
                    disabled={ratesLoading}
                    className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 transition hover:border-orange-300 hover:text-orange-600 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${ratesLoading ? "animate-spin" : ""}`}
                    />
                    Refresh rate
                  </button>
                </div>

                {error && <ErrorBanner message={error} />}

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={
                      submitting || !wallet.ready || !destination || rate === null
                    }
                    className={primaryButtonClass}
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowLeftRight className="h-4 w-4" />
                    )}
                    Confirm conversion
                  </button>
                  <Link to="/app/wallet" className={secondaryButtonClass}>
                    Cancel
                  </Link>
                </div>
              </form>
            )}

            {mode === "nova" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitNova();
                }}
              >
                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  Send to a Nova Bank customer
                </h3>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="nova-recipient" className={labelClass}>
                      {wallet.isUsd
                        ? "Recipient account number"
                        : "Recipient email address"}
                    </label>
                    <input
                      id="nova-recipient"
                      type={wallet.isUsd ? "text" : "email"}
                      inputMode={wallet.isUsd ? "numeric" : "email"}
                      autoComplete="off"
                      placeholder={
                        wallet.isUsd
                          ? "10-digit account number"
                          : "customer@example.com"
                      }
                      value={recipient}
                      onChange={(event) => setRecipient(event.target.value)}
                      className={inputClass}
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      {wallet.isUsd
                        ? "Sent from your checking account."
                        : "Use the email they signed up with. It lands in their same wallet instantly."}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="nova-amount" className={labelClass}>
                      Amount ({wallet.code})
                    </label>
                    <input
                      id="nova-amount"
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
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Available{" "}
                      {formatWalletAmount(wallet.symbol, wallet.decimals, wallet.balance)}
                    </p>
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="nova-description" className={labelClass}>
                      Description (optional)
                    </label>
                    <input
                      id="nova-description"
                      type="text"
                      autoComplete="off"
                      placeholder="What is this for?"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                {error && <ErrorBanner message={error} />}

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={submitting || !wallet.ready}
                    className={primaryButtonClass}
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Confirm send
                  </button>
                  <Link to="/app/wallet" className={secondaryButtonClass}>
                    Cancel
                  </Link>
                </div>
              </form>
            )}

            {mode === "external" && (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitExternal();
                }}
              >
                <h3 className="text-base font-extrabold text-slate-900 dark:text-slate-100">
                  Send to other banks
                </h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Fill in the other bank details. You get a branded
                  transaction slip when the transfer succeeds.
                </p>
                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="external-bank" className={labelClass}>
                      Bank name
                    </label>
                    <input
                      id="external-bank"
                      type="text"
                      autoComplete="off"
                      placeholder="For example GTBank"
                      value={bankName}
                      onChange={(event) => setBankName(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="external-account-name" className={labelClass}>
                      Account holder name
                    </label>
                    <input
                      id="external-account-name"
                      type="text"
                      autoComplete="off"
                      placeholder="Full name on the account"
                      value={accountName}
                      onChange={(event) => setAccountName(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="external-account-number" className={labelClass}>
                      Account number
                    </label>
                    <input
                      id="external-account-number"
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      placeholder="Account number"
                      value={accountNumber}
                      onChange={(event) => setAccountNumber(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="external-country" className={labelClass}>
                      Country
                    </label>
                    <input
                      id="external-country"
                      type="text"
                      autoComplete="country-name"
                      placeholder="For example Nigeria"
                      value={country}
                      onChange={(event) => setCountry(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label htmlFor="external-amount" className={labelClass}>
                      Amount ({wallet.code})
                    </label>
                    <input
                      id="external-amount"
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
                    />
                    <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                      Available{" "}
                      {formatWalletAmount(wallet.symbol, wallet.decimals, wallet.balance)}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="external-description" className={labelClass}>
                      Description (optional)
                    </label>
                    <input
                      id="external-description"
                      type="text"
                      autoComplete="off"
                      placeholder="What is this for?"
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>

                {error && <ErrorBanner message={error} />}

                <div className="mt-6 flex flex-wrap gap-3">
                  <button
                    type="submit"
                    disabled={submitting || !wallet.ready}
                    className={primaryButtonClass}
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Building2 className="h-4 w-4" />
                    )}
                    Send to other bank
                  </button>
                  <Link to="/app/wallet" className={secondaryButtonClass}>
                    Cancel
                  </Link>
                </div>
              </form>
            )}
          </section>

        </>
      )}
    </div>
  );
}
