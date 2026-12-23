import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Bell,
  Briefcase,
  Calculator,
  CircleHelp,
  Coins,
  CreditCard,
  Gift,
  History,
  IdCard,
  Landmark,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Menu,
  PiggyBank,
  Receipt,
  RefreshCw,
  Search,
  ShieldAlert,
  Unlock,
  Users,
  Vault,
  Wallet,
  X,
} from "lucide-react";
import LoanPlansAdmin from "../components/LoanPlansAdmin";
import SavingsPlansAdmin from "../components/SavingsPlansAdmin";
import FaqsAdmin from "../components/FaqsAdmin";
import NewsletterAdmin from "../components/NewsletterAdmin";
import WalletsAdmin from "../components/WalletsAdmin";
import PaymentLinksAdmin from "../components/admin/PaymentLinksAdmin";
import BillPaymentsAdmin from "../components/admin/BillPaymentsAdmin";
import DpsAdmin from "../components/admin/DpsAdmin";
import FdrAdmin from "../components/admin/FdrAdmin";
import RewardsAdmin from "../components/admin/RewardsAdmin";
import SupportAdmin from "../components/admin/SupportAdmin";
import IdVerificationAdmin from "../components/admin/IdVerificationAdmin";
import BusinessAccountsAdmin from "../components/admin/BusinessAccountsAdmin";
import NotificationsAdmin from "../components/admin/NotificationsAdmin";
import Logo from "../components/Logo";
import UserAvatar from "../components/UserAvatar";
import {
  ErrorBanner,
  SkeletonRows,
  SuccessBanner,
  TransactionRow,
  inputClass,
  labelClass,
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";
import { useAuth } from "../lib/auth";
import {
  TRANSACTION_LABELS,
  accountLabel,
  formatTxDate,
  formatTxDateTime,
  parseAmount,
} from "../lib/banking";
import { formatUsd } from "../lib/format";
import { requireSupabase } from "../lib/supabase";
function profileAvatarColour(profile: Profile): string | null {
  const colour = profile.preferences?.avatar_color;
  return typeof colour === "string" ? colour : null;
}

import type {
  Account,
  BankCard,
  Beneficiary,
  Loan,
  LoanStatus,
  Profile,
  Transaction,
  TransactionType,
  UserRole,
} from "../lib/types";

type AdminTab =
  | "overview"
  | "users"
  | "accounts"
  | "loans"
  | "loan-plans"
  | "savings-plans"
  | "faqs"
  | "newsletter"
  | "wallets"
  | "cards"
  | "transactions"
  | "payment-links"
  | "bill-payments"
  | "dps"
  | "fdr"
  | "rewards"
  | "business-accounts"
  | "support"
  | "id-verification"
  | "notifications";

interface AdminData {
  profiles: Profile[];
  roles: UserRole[];
  accounts: Account[];
  cards: BankCard[];
  loans: Loan[];
  recentTransactions: Transaction[];
  transactionTotal: number;
  transactionsToday: number;
}

interface ConfirmState {
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  action: () => Promise<void>;
}

interface AdminTabItem {
  id: AdminTab;
  label: string;
  icon: typeof LayoutDashboard;
}

/**
 * Admin navigation grouped in the same categories as the customer
 * dashboard drawer, so every customer feature has an obvious admin home.
 */
const NAV_CATEGORIES: { label: string; tabs: AdminTabItem[] }[] = [
  {
    label: "Overview",
    tabs: [
      { id: "overview", label: "Overview", icon: LayoutDashboard },
      { id: "users", label: "Users", icon: Users },
      { id: "accounts", label: "Accounts", icon: Wallet },
      { id: "transactions", label: "Transactions", icon: History },
    ],
  },
  {
    label: "Banking",
    tabs: [
      { id: "cards", label: "Cards", icon: CreditCard },
      { id: "wallets", label: "Wallets", icon: Coins },
    ],
  },
  {
    label: "Pay",
    tabs: [
      { id: "payment-links", label: "Payment links", icon: Link2 },
      { id: "bill-payments", label: "Bill payments", icon: Receipt },
    ],
  },
  {
    label: "Grow",
    tabs: [
      { id: "loans", label: "Loans", icon: Landmark },
      { id: "loan-plans", label: "Loan plans", icon: Calculator },
      { id: "savings-plans", label: "Savings plans", icon: PiggyBank },
      { id: "dps", label: "DPS", icon: PiggyBank },
      { id: "fdr", label: "FDR", icon: Vault },
    ],
  },
  {
    label: "Earn",
    tabs: [{ id: "rewards", label: "Referrals and rewards", icon: Gift }],
  },
  {
    label: "Account",
    tabs: [
      { id: "business-accounts", label: "Business accounts", icon: Briefcase },
      { id: "support", label: "Support tickets", icon: LifeBuoy },
      { id: "id-verification", label: "ID verification", icon: IdCard },
      { id: "notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Content",
    tabs: [
      { id: "faqs", label: "FAQs", icon: CircleHelp },
      { id: "newsletter", label: "Newsletter", icon: Mail },
    ],
  },
];

const TABS: AdminTabItem[] = NAV_CATEGORIES.flatMap(
  (category) => category.tabs,
);

const TRANSACTION_TYPES = Object.keys(
  TRANSACTION_LABELS,
) as TransactionType[];

function friendlyAdminError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : "Something went wrong. Please try again.";
  const lower = message.toLowerCase();
  if (
    lower.includes("could not find the function") ||
    lower.includes("schema cache") ||
    lower.includes("pgrst202")
  ) {
    return "This admin action is not switched on yet. Run db/phase4-admin.sql in the Supabase SQL Editor, then try again.";
  }
  if (lower.includes("only an admin")) {
    return "Only an admin can do that. Check that your account has the admin role in the database.";
  }
  if (lower.includes("insufficient funds")) {
    return "That debit would take the balance below zero. Enter a smaller amount.";
  }
  if (lower.includes("permission denied")) {
    return "Permission denied. Make sure the Phase 4 SQL has been run in your Supabase project.";
  }
  return message;
}

function statusBadgeClass(status: string): string {
  switch (status) {
    case "active":
    case "paid_off":
      return "bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300";
    case "pending":
    case "approved":
      return "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300";
    case "frozen":
      return "bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300";
    case "rejected":
    case "cancelled":
    case "closed":
    case "defaulted":
      return "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300";
    default:
      return "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300";
  }
}

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase ${statusBadgeClass(status)}`}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

function StatCard({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
      <p className="text-xs font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
        {label}
      </p>
      <p className="mt-2 truncate text-2xl font-extrabold text-slate-900 dark:text-slate-100 sm:text-3xl">
        {value}
      </p>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{detail}</p>
    </div>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center">
      <p className="font-extrabold text-slate-900 dark:text-slate-100">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">{body}</p>
    </div>
  );
}

function SearchField({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-4 h-5 w-5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          id={id}
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={placeholder}
          className={`${inputClass} pl-11`}
        />
      </div>
    </div>
  );
}

const selectClass =
  "min-h-12 w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-base font-semibold text-slate-700 dark:text-slate-300 shadow-sm outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 sm:w-auto";

const smallButtonClass =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold shadow-sm transition disabled:cursor-not-allowed disabled:opacity-50";

export default function Admin() {
  const { isAdmin, user, signOut } = useAuth();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<AdminTab>(() => {
    const requested = searchParams.get("tab");
    return TABS.some((item) => item.id === requested)
      ? (requested as AdminTab)
      : "overview";
  });
  const [navOpen, setNavOpen] = useState(false);
  const navCloseRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!navOpen) return;
    navCloseRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [navOpen]);
  const [data, setData] = useState<AdminData | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [userSearch, setUserSearch] = useState("");
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedUserTx, setSelectedUserTx] = useState<Transaction[]>([]);
  const [selectedUserTxLoading, setSelectedUserTxLoading] = useState(false);
  const [selectedUserBeneficiaries, setSelectedUserBeneficiaries] = useState<
    Beneficiary[]
  >([]);

  const [accountSearch, setAccountSearch] = useState("");
  const [accountStatus, setAccountStatus] = useState("all");
  const [accountType, setAccountType] = useState("all");
  const [adjustingId, setAdjustingId] = useState<string | null>(null);
  const [adjustDirection, setAdjustDirection] = useState<"credit" | "debit">(
    "credit",
  );
  const [adjustAmount, setAdjustAmount] = useState("");
  const [adjustReason, setAdjustReason] = useState("");
  const [adjustError, setAdjustError] = useState<string | null>(null);

  const [loanSearch, setLoanSearch] = useState("");
  const [loanStatus, setLoanStatus] = useState<"all" | LoanStatus>("all");

  const [cardSearch, setCardSearch] = useState("");
  const [cardStatus, setCardStatus] = useState("all");

  const [txSearch, setTxSearch] = useState("");
  const [txType, setTxType] = useState<"all" | TransactionType>("all");
  const [txRows, setTxRows] = useState<Transaction[]>([]);
  const [txLoading, setTxLoading] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);
  const [txHasMore, setTxHasMore] = useState(false);
  const [txLoaded, setTxLoaded] = useState(false);
  const [navBadges, setNavBadges] = useState<Record<string, number>>({});

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const supabase = requireSupabase();
      const startToday = new Date();
      startToday.setHours(0, 0, 0, 0);
      const [
        profilesRes,
        rolesRes,
        accountsRes,
        cardsRes,
        loansRes,
        recentTxRes,
        txTotalRes,
        txTodayRes,
      ] = await Promise.all([
        supabase
          .from("profiles")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase.from("user_roles").select("*").order("created_at"),
        supabase.from("accounts").select("*").order("created_at"),
        supabase.from("cards").select("*").order("created_at"),
        supabase
          .from("loans")
          .select("*")
          .order("created_at", { ascending: false }),
        supabase
          .from("transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(8),
        supabase
          .from("transactions")
          .select("id", { count: "exact", head: true }),
        supabase
          .from("transactions")
          .select("id", { count: "exact", head: true })
          .gte("created_at", startToday.toISOString()),
      ]);
      const firstError = [
        profilesRes.error,
        rolesRes.error,
        accountsRes.error,
        cardsRes.error,
        loansRes.error,
        recentTxRes.error,
        txTotalRes.error,
        txTodayRes.error,
      ].find(Boolean);
      if (firstError) throw firstError;
      setData({
        profiles: (profilesRes.data as Profile[] | null) ?? [],
        roles: (rolesRes.data as UserRole[] | null) ?? [],
        accounts: (accountsRes.data as Account[] | null) ?? [],
        cards: (cardsRes.data as BankCard[] | null) ?? [],
        loans: (loansRes.data as Loan[] | null) ?? [],
        recentTransactions:
          (recentTxRes.data as Transaction[] | null) ?? [],
        transactionTotal: txTotalRes.count ?? 0,
        transactionsToday: txTodayRes.count ?? 0,
      });
    } catch (err) {
      setLoadError(friendlyAdminError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAdmin) void loadData();
  }, [isAdmin, loadData]);

  // Pending counts for drawer badges. Each query fails quietly on its own
  // so a missing table never blocks the rest of the panel.
  useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    (async () => {
      const supabase = requireSupabase();
      const count = async (
        table: string,
        column: string,
        values: string[],
      ) => {
        const { count: total, error } = await supabase
          .from(table)
          .select("id", { count: "exact", head: true })
          .in(column, values);
        return error ? 0 : (total ?? 0);
      };
      const [support, idPending, deposits] = await Promise.all([
        count("support_tickets", "status", ["open", "in_progress"]),
        count("id_verifications", "status", ["pending"]),
        count("deposit_requests", "status", ["pending"]),
      ]);
      if (!cancelled) {
        setNavBadges({
          support,
          "id-verification": idPending,
          wallets: deposits,
        });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, tab]);

  const profileById = useMemo(() => {
    const map = new Map<string, Profile>();
    data?.profiles.forEach((profile) => map.set(profile.id, profile));
    return map;
  }, [data]);

  const accountById = useMemo(() => {
    const map = new Map<string, Account>();
    data?.accounts.forEach((account) => map.set(account.id, account));
    return map;
  }, [data]);

  const rolesByUser = useMemo(() => {
    const map = new Map<string, string[]>();
    data?.roles.forEach((role) => {
      const existing = map.get(role.user_id) ?? [];
      existing.push(role.role);
      map.set(role.user_id, existing);
    });
    return map;
  }, [data]);

  const ownerName = useCallback(
    (userId: string) => {
      const profile = profileById.get(userId);
      return profile?.full_name?.trim() || profile?.email || "Unknown customer";
    },
    [profileById],
  );

  const loadTransactions = useCallback(
    async (reset: boolean, offset: number) => {
      setTxLoading(true);
      setTxError(null);
      try {
        let query = requireSupabase()
          .from("transactions")
          .select("*")
          .order("created_at", { ascending: false })
          .range(offset, offset + 49);
        const term = txSearch.trim().replace(/[%_\\]/g, "");
        if (term) query = query.ilike("description", `%${term}%`);
        if (txType !== "all") query = query.eq("type", txType);
        const { data: rows, error } = await query;
        if (error) throw error;
        const next = (rows as Transaction[] | null) ?? [];
        setTxRows((current) => (reset ? next : [...current, ...next]));
        setTxHasMore(next.length === 50);
        setTxLoaded(true);
      } catch (err) {
        setTxError(friendlyAdminError(err));
      } finally {
        setTxLoading(false);
      }
    },
    [txSearch, txType],
  );

  useEffect(() => {
    if (!isAdmin || tab !== "transactions") return;
    const timer = window.setTimeout(() => {
      void loadTransactions(true, 0);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [isAdmin, tab, loadTransactions]);

  useEffect(() => {
    if (!selectedUserId) {
      setSelectedUserTx([]);
      setSelectedUserBeneficiaries([]);
      return;
    }
    requireSupabase()
      .from("beneficiaries")
      .select("*")
      .eq("user_id", selectedUserId)
      .order("created_at", { ascending: false })
      .then(({ data: rows, error }) => {
        if (!error) {
          setSelectedUserBeneficiaries(
            (rows as Beneficiary[] | null) ?? [],
          );
        }
      });
    let cancelled = false;
    setSelectedUserTxLoading(true);
    requireSupabase()
      .from("transactions")
      .select("*")
      .eq("user_id", selectedUserId)
      .order("created_at", { ascending: false })
      .limit(10)
      .then(({ data: rows, error }) => {
        if (cancelled) return;
        if (!error) {
          setSelectedUserTx((rows as Transaction[] | null) ?? []);
        }
        setSelectedUserTxLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedUserId]);

  async function runAction(
    key: string,
    successMessage: string,
    action: () => Promise<void>,
  ) {
    setBusyKey(key);
    setActionError(null);
    setSuccess(null);
    try {
      await action();
      setSuccess(successMessage);
      await loadData();
      if (txLoaded) void loadTransactions(true, 0);
    } catch (err) {
      setActionError(friendlyAdminError(err));
    } finally {
      setBusyKey(null);
    }
  }

  async function callRpc(name: string, args: Record<string, unknown>) {
    const { error } = await requireSupabase().rpc(name, args);
    if (error) throw error;
  }

  async function handleConfirm() {
    if (!confirm) return;
    setConfirmBusy(true);
    try {
      await confirm.action();
      setConfirm(null);
    } finally {
      setConfirmBusy(false);
    }
  }

  const pendingLoans =
    data?.loans.filter((loan) => loan.status === "pending") ?? [];
  const totalBalances =
    data?.accounts
      .filter((account) => account.status !== "closed")
      .reduce((sum, account) => sum + Number(account.balance), 0) ?? 0;
  const activeOutstanding =
    data?.loans
      .filter((loan) => loan.status === "active")
      .reduce((sum, loan) => sum + Number(loan.outstanding_balance), 0) ?? 0;
  const checkingBalance =
    data?.accounts
      .filter((account) => account.account_type === "checking")
      .reduce((sum, account) => sum + Number(account.balance), 0) ?? 0;
  const savingsBalance =
    data?.accounts
      .filter((account) => account.account_type === "savings")
      .reduce((sum, account) => sum + Number(account.balance), 0) ?? 0;
  const balanceBarTotal = Math.max(checkingBalance + savingsBalance, 1);

  const filteredUsers = (data?.profiles ?? []).filter((profile) => {
    const term = userSearch.trim().toLowerCase();
    if (!term) return true;
    return (
      (profile.full_name ?? "").toLowerCase().includes(term) ||
      profile.email.toLowerCase().includes(term)
    );
  });

  const filteredAccounts = (data?.accounts ?? []).filter((account) => {
    const term = accountSearch.trim().toLowerCase();
    const matchesSearch =
      !term ||
      ownerName(account.user_id).toLowerCase().includes(term) ||
      (profileById.get(account.user_id)?.email ?? "")
        .toLowerCase()
        .includes(term) ||
      account.account_number.includes(term);
    return (
      matchesSearch &&
      (accountStatus === "all" || account.status === accountStatus) &&
      (accountType === "all" || account.account_type === accountType)
    );
  });

  const filteredLoans = (data?.loans ?? []).filter((loan) => {
    const term = loanSearch.trim().toLowerCase();
    const matchesSearch =
      !term ||
      ownerName(loan.user_id).toLowerCase().includes(term) ||
      (loan.purpose ?? "").toLowerCase().includes(term);
    return (
      matchesSearch && (loanStatus === "all" || loan.status === loanStatus)
    );
  });

  const filteredCards = (data?.cards ?? []).filter((card) => {
    const term = cardSearch.trim().toLowerCase();
    const matchesSearch =
      !term ||
      ownerName(card.user_id).toLowerCase().includes(term) ||
      card.card_number.slice(-4).includes(term) ||
      card.card_type.includes(term);
    return (
      matchesSearch && (cardStatus === "all" || card.status === cardStatus)
    );
  });

  const selectedUser = selectedUserId
    ? profileById.get(selectedUserId)
    : undefined;

  function askAccountStatus(account: Account, next: "active" | "frozen") {
    const run = () =>
      runAction(
        `account-${account.id}`,
        next === "frozen"
          ? `Account ending ${account.account_number.slice(-4)} is now frozen.`
          : `Account ending ${account.account_number.slice(-4)} is active again.`,
        () =>
          callRpc("admin_set_account_status", {
            p_account_id: account.id,
            p_status: next,
          }),
      );
    if (next === "frozen") {
      setConfirm({
        title: "Freeze this account?",
        body: `${ownerName(account.user_id)} will not be able to move money from the ${account.account_type} account ending ${account.account_number.slice(-4)} until you unfreeze it.`,
        confirmLabel: "Freeze account",
        danger: true,
        action: run,
      });
    } else {
      void run();
    }
  }

  function askCardStatus(card: BankCard, next: "active" | "frozen") {
    const run = () =>
      runAction(
        `card-${card.id}`,
        next === "frozen"
          ? `Card ending ${card.card_number.slice(-4)} is now frozen.`
          : `Card ending ${card.card_number.slice(-4)} is active again.`,
        () =>
          callRpc("admin_set_card_status", {
            p_card_id: card.id,
            p_status: next,
          }),
      );
    if (next === "frozen") {
      setConfirm({
        title: "Freeze this card?",
        body: `The ${card.card_type} card ending ${card.card_number.slice(-4)} for ${ownerName(card.user_id)} will stop working until you unfreeze it.`,
        confirmLabel: "Freeze card",
        danger: true,
        action: run,
      });
    } else {
      void run();
    }
  }

  function submitAdjustment(account: Account) {
    const amount = parseAmount(adjustAmount);
    const reason = adjustReason.trim();
    if (!amount) {
      setAdjustError("Enter a valid amount greater than zero.");
      return;
    }
    if (!reason) {
      setAdjustError("Enter a reason. The customer will see it.");
      return;
    }
    if (adjustDirection === "debit" && amount > Number(account.balance)) {
      setAdjustError("That debit is more than the account balance.");
      return;
    }
    setAdjustError(null);
    const signed = adjustDirection === "credit" ? amount : -amount;
    const newBalance = Number(account.balance) + signed;
    setConfirm({
      title:
        adjustDirection === "credit"
          ? "Credit this account?"
          : "Debit this account?",
      body: `${adjustDirection === "credit" ? "Add" : "Remove"} ${formatUsd(amount)} ${adjustDirection === "credit" ? "to" : "from"} the ${account.account_type} account ending ${account.account_number.slice(-4)} owned by ${ownerName(account.user_id)}. New balance will be ${formatUsd(newBalance)}. Reason: ${reason}`,
      confirmLabel:
        adjustDirection === "credit" ? "Credit account" : "Debit account",
      danger: adjustDirection === "debit",
      action: () =>
        runAction(
          `adjust-${account.id}`,
          `Balance adjusted. New balance is ${formatUsd(newBalance)}.`,
          async () => {
            await callRpc("admin_adjust_balance", {
              p_account_id: account.id,
              p_amount: signed,
              p_reason: reason,
            });
            setAdjustingId(null);
            setAdjustAmount("");
            setAdjustReason("");
          },
        ),
    });
  }

  function renderOverview() {
    if (!data) return null;
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <StatCard
            label="Total users"
            value={String(data.profiles.length)}
            detail="Registered customers"
          />
          <StatCard
            label="Total accounts"
            value={String(data.accounts.length)}
            detail="Checking and savings"
          />
          <StatCard
            label="Balances held"
            value={formatUsd(totalBalances)}
            detail="Active and frozen accounts"
          />
          <StatCard
            label="Pending loans"
            value={String(pendingLoans.length)}
            detail={
              pendingLoans.length
                ? "Waiting for your decision"
                : "Nothing waiting"
            }
          />
          <StatCard
            label="Active loans owed"
            value={formatUsd(activeOutstanding)}
            detail="Outstanding across active loans"
          />
          <StatCard
            label="Transactions today"
            value={String(data.transactionsToday)}
            detail={`${data.transactionTotal} in total`}
          />
          <StatCard
            label="Cards issued"
            value={String(data.cards.length)}
            detail={`${data.cards.filter((card) => card.status === "frozen").length} frozen`}
          />
          <StatCard
            label="Frozen accounts"
            value={String(
              data.accounts.filter((account) => account.status === "frozen")
                .length,
            )}
            detail="Blocked from moving money"
          />
        </div>

        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            Balances by account type
          </h2>
          <div className="mt-5 space-y-4">
            {[
              { label: "Checking", value: checkingBalance },
              { label: "Savings", value: savingsBalance },
            ].map((row) => (
              <div key={row.label}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-bold text-slate-700 dark:text-slate-300">{row.label}</span>
                  <span className="font-extrabold text-slate-900 dark:text-slate-100">
                    {formatUsd(row.value)}
                  </span>
                </div>
                <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div
                    className="nova-gradient h-full rounded-full"
                    style={{
                      width: `${Math.max(2, (row.value / balanceBarTotal) * 100)}%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
          {pendingLoans.length > 0 && (
            <button
              type="button"
              onClick={() => setTab("loans")}
              className={`${primaryButtonClass} mt-6 w-full sm:w-auto`}
            >
              Review {pendingLoans.length} pending{" "}
              {pendingLoans.length === 1 ? "loan" : "loans"}
            </button>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Recent sign-ups
            </h2>
            {data.profiles.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">No users yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                {data.profiles.slice(0, 5).map((profile) => (
                  <li
                    key={profile.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <UserAvatar
                        url={profile.avatar_url}
                        name={profile.full_name}
                        email={profile.email}
                        colourId={profileAvatarColour(profile)}
                        className="h-10 w-10"
                        textClassName="text-xs"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {profile.full_name?.trim() || profile.email}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          {profile.email}
                        </p>
                      </div>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-slate-500 dark:text-slate-400">
                      {formatTxDate(profile.created_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6">
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
              Recent transactions
            </h2>
            {data.recentTransactions.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
                No transactions yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {data.recentTransactions.slice(0, 5).map((tx) => {
                  const account = accountById.get(tx.account_id);
                  return (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      accountName={`${ownerName(tx.user_id)}${account ? `, ${accountLabel(account)}` : ""}`}
                    />
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </div>
    );
  }

  function renderUsers() {
    if (!data) return null;
    const userAccounts = selectedUser
      ? data.accounts.filter((account) => account.user_id === selectedUser.id)
      : [];
    const userCards = selectedUser
      ? data.cards.filter((card) => card.user_id === selectedUser.id)
      : [];
    const userLoans = selectedUser
      ? data.loans.filter((loan) => loan.user_id === selectedUser.id)
      : [];

    return (
      <div className="space-y-5">
        <SearchField
          id="admin-user-search"
          label="Search users"
          value={userSearch}
          onChange={setUserSearch}
          placeholder="Search by name or email"
        />
        {filteredUsers.length === 0 ? (
          <EmptyState
            title="No users found"
            body="Try a different name or email search."
          />
        ) : (
          <ul className="grid gap-4 md:grid-cols-2">
            {filteredUsers.map((profile) => {
              const roles = rolesByUser.get(profile.id) ?? ["customer"];
              const balance = data.accounts
                .filter((account) => account.user_id === profile.id)
                .reduce((sum, account) => sum + Number(account.balance), 0);
              const selected = selectedUserId === profile.id;
              return (
                <li key={profile.id}>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedUserId(selected ? null : profile.id)
                    }
                    aria-expanded={selected}
                    className={`min-h-11 w-full rounded-3xl border bg-white dark:bg-slate-900 p-5 text-left shadow-sm transition hover:border-violet-300 dark:hover:border-violet-700 ${selected ? "border-violet-500 ring-2 ring-violet-200 dark:ring-violet-800" : "border-slate-200 dark:border-slate-800"}`}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="flex min-w-0 items-center gap-3">
                        <UserAvatar
                          url={profile.avatar_url}
                          name={profile.full_name}
                          email={profile.email}
                          colourId={profileAvatarColour(profile)}
                          className="h-11 w-11"
                          textClassName="text-sm"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-extrabold text-slate-900 dark:text-slate-100">
                            {profile.full_name?.trim() || profile.email}
                          </span>
                          <span className="block truncate text-sm text-slate-500 dark:text-slate-400">
                            {profile.email}
                          </span>
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-extrabold text-slate-900 dark:text-slate-100">
                          {formatUsd(balance)}
                        </span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          Joined {formatTxDate(profile.created_at)}
                        </span>
                      </span>
                    </span>
                    <span className="mt-3 flex flex-wrap gap-2">
                      {roles.map((role) => (
                        <span
                          key={role}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold tracking-wide uppercase ${role === "admin" ? "bg-violet-100 dark:bg-violet-900 text-violet-700 dark:text-violet-300" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"}`}
                        >
                          {role}
                        </span>
                      ))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {selectedUser && (
          <section className="rounded-3xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-slate-900 p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <UserAvatar
                  url={selectedUser.avatar_url}
                  name={selectedUser.full_name}
                  email={selectedUser.email}
                  colourId={profileAvatarColour(selectedUser)}
                  className="h-12 w-12"
                  textClassName="text-base"
                />
                <div className="min-w-0">
                  <h2 className="truncate text-xl font-extrabold text-slate-900 dark:text-slate-100">
                    {selectedUser.full_name?.trim() || selectedUser.email}
                  </h2>
                  <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                    {selectedUser.email}, joined{" "}
                    {formatTxDate(selectedUser.created_at)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUserId(null)}
                className={`${smallButtonClass} border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800`}
              >
                <X className="h-4 w-4" /> Close
              </button>
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-3">
              <div className="min-w-0">
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100">Accounts</h3>
                {userAccounts.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No accounts.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {userAccounts.map((account) => (
                      <li
                        key={account.id}
                        className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100 capitalize">
                            {account.account_type}
                          </span>
                          <StatusBadge status={account.status} />
                        </div>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          {account.account_number}
                        </p>
                        <p className="mt-1 font-extrabold text-slate-900 dark:text-slate-100">
                          {formatUsd(Number(account.balance))}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="min-w-0">
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100">Cards</h3>
                {userCards.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No cards.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {userCards.map((card) => (
                      <li key={card.id} className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100 capitalize">
                            {card.card_type} card
                          </span>
                          <StatusBadge status={card.status} />
                        </div>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          Ending {card.card_number.slice(-4)}, limit{" "}
                          {formatUsd(Number(card.spending_limit))}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="min-w-0">
                <h3 className="font-extrabold text-slate-900 dark:text-slate-100">Loans</h3>
                {userLoans.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">No loans.</p>
                ) : (
                  <ul className="mt-3 space-y-3">
                    {userLoans.map((loan) => (
                      <li key={loan.id} className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 dark:text-slate-100">
                            {formatUsd(Number(loan.principal))}
                          </span>
                          <StatusBadge status={loan.status} />
                        </div>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                          {loan.term_months} months, outstanding{" "}
                          {formatUsd(Number(loan.outstanding_balance))}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <h3 className="mt-6 font-extrabold text-slate-900 dark:text-slate-100">
              Beneficiaries
            </h3>
            {selectedUserBeneficiaries.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                No saved beneficiaries.
              </p>
            ) : (
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {selectedUserBeneficiaries.map((beneficiary) => (
                  <li
                    key={beneficiary.id}
                    className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-bold text-slate-900 dark:text-slate-100">
                        {beneficiary.nickname}
                      </span>
                      <span className="block text-sm text-slate-500 dark:text-slate-400">
                        {beneficiary.account_number}
                      </span>
                    </span>
                    <button
                      type="button"
                      disabled={busyKey === `beneficiary-${beneficiary.id}`}
                      onClick={() =>
                        setConfirm({
                          title: "Delete beneficiary?",
                          body: `${beneficiary.nickname} (${beneficiary.account_number}) will be removed from this customer's saved beneficiaries.`,
                          confirmLabel: "Delete beneficiary",
                          danger: true,
                          action: () =>
                            runAction(
                              `beneficiary-${beneficiary.id}`,
                              "Beneficiary deleted.",
                              async () => {
                                const { error } = await requireSupabase()
                                  .from("beneficiaries")
                                  .delete()
                                  .eq("id", beneficiary.id);
                                if (error) throw error;
                                setSelectedUserBeneficiaries((current) =>
                                  current.filter(
                                    (item) => item.id !== beneficiary.id,
                                  ),
                                );
                              },
                            ),
                        })
                      }
                      className={`${smallButtonClass} shrink-0 border border-rose-200 dark:border-rose-800 bg-white dark:bg-slate-900 text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950`}
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <h3 className="mt-6 font-extrabold text-slate-900 dark:text-slate-100">
              Recent transactions
            </h3>
            {selectedUserTxLoading ? (
              <p className="mt-3 flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading
                transactions
              </p>
            ) : selectedUserTx.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
                No transactions for this customer yet.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {selectedUserTx.map((tx) => {
                  const account = accountById.get(tx.account_id);
                  return (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      accountName={account ? accountLabel(account) : undefined}
                    />
                  );
                })}
              </ul>
            )}
          </section>
        )}
      </div>
    );
  }

  function renderAccounts() {
    if (!data) return null;
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchField
            id="admin-account-search"
            label="Search accounts"
            value={accountSearch}
            onChange={setAccountSearch}
            placeholder="Search customer or account number"
          />
          <label className="sr-only" htmlFor="admin-account-status">
            Filter by status
          </label>
          <select
            id="admin-account-status"
            value={accountStatus}
            onChange={(event) => setAccountStatus(event.target.value)}
            className={selectClass}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="frozen">Frozen</option>
            <option value="closed">Closed</option>
          </select>
          <label className="sr-only" htmlFor="admin-account-type">
            Filter by type
          </label>
          <select
            id="admin-account-type"
            value={accountType}
            onChange={(event) => setAccountType(event.target.value)}
            className={selectClass}
          >
            <option value="all">All types</option>
            <option value="checking">Checking</option>
            <option value="savings">Savings</option>
          </select>
        </div>

        {filteredAccounts.length === 0 ? (
          <EmptyState
            title="No accounts found"
            body="Try a different search or filter."
          />
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {filteredAccounts.map((account) => {
              const busy = busyKey === `account-${account.id}`;
              const adjusting = adjustingId === account.id;
              return (
                <li
                  key={account.id}
                  className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-slate-900 dark:text-slate-100">
                        {ownerName(account.user_id)}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400 capitalize">
                        {account.account_type}, {account.account_number}
                      </p>
                    </div>
                    <StatusBadge status={account.status} />
                  </div>
                  <p className="mt-4 text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                    {formatUsd(Number(account.balance))}
                  </p>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Opened {formatTxDate(account.created_at)}
                    {account.account_type === "savings"
                      ? `, ${(Number(account.interest_rate) * 100).toFixed(2)}% APY`
                      : ""}
                  </p>

                  <div className="mt-4 flex flex-wrap gap-2">
                    {account.status === "active" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => askAccountStatus(account, "frozen")}
                        className={`${smallButtonClass} bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900`}
                      >
                        <Lock className="h-4 w-4" /> Freeze
                      </button>
                    )}
                    {account.status === "frozen" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => askAccountStatus(account, "active")}
                        className={`${smallButtonClass} bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900`}
                      >
                        <Unlock className="h-4 w-4" /> Unfreeze
                      </button>
                    )}
                    {account.status !== "closed" && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustingId(adjusting ? null : account.id);
                          setAdjustError(null);
                        }}
                        aria-expanded={adjusting}
                        className={`${smallButtonClass} bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900`}
                      >
                        Adjust balance
                      </button>
                    )}
                  </div>

                  {adjusting && (
                    <form
                      className="mt-5 space-y-4 rounded-2xl bg-slate-50 dark:bg-slate-800 p-4"
                      onSubmit={(event) => {
                        event.preventDefault();
                        submitAdjustment(account);
                      }}
                    >
                      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Adjustment type">
                        {(["credit", "debit"] as const).map((direction) => (
                          <button
                            key={direction}
                            type="button"
                            onClick={() => setAdjustDirection(direction)}
                            aria-pressed={adjustDirection === direction}
                            className={`min-h-11 rounded-full px-4 py-2 text-sm font-extrabold capitalize transition ${adjustDirection === direction ? "nova-gradient text-white shadow" : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 shadow-sm"}`}
                          >
                            {direction}
                          </button>
                        ))}
                      </div>
                      <div>
                        <label
                          htmlFor={`adjust-amount-${account.id}`}
                          className={labelClass}
                        >
                          Amount in USD
                        </label>
                        <input
                          id={`adjust-amount-${account.id}`}
                          inputMode="decimal"
                          value={adjustAmount}
                          onChange={(event) =>
                            setAdjustAmount(event.target.value)
                          }
                          placeholder="100.00"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`adjust-reason-${account.id}`}
                          className={labelClass}
                        >
                          Reason
                        </label>
                        <input
                          id={`adjust-reason-${account.id}`}
                          value={adjustReason}
                          onChange={(event) =>
                            setAdjustReason(event.target.value)
                          }
                          placeholder="Customer will see this reason"
                          className={inputClass}
                        />
                      </div>
                      {adjustError && (
                        <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300">
                          {adjustError}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <button type="submit" className={primaryButtonClass}>
                          Review adjustment
                        </button>
                        <button
                          type="button"
                          onClick={() => setAdjustingId(null)}
                          className={secondaryButtonClass}
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  function renderLoans() {
    if (!data) return null;
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchField
            id="admin-loan-search"
            label="Search loans"
            value={loanSearch}
            onChange={setLoanSearch}
            placeholder="Search customer or purpose"
          />
          <label className="sr-only" htmlFor="admin-loan-status">
            Filter loans by status
          </label>
          <select
            id="admin-loan-status"
            value={loanStatus}
            onChange={(event) =>
              setLoanStatus(event.target.value as "all" | LoanStatus)
            }
            className={selectClass}
          >
            <option value="all">All statuses</option>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="active">Active</option>
            <option value="paid_off">Paid off</option>
            <option value="rejected">Rejected</option>
            <option value="defaulted">Defaulted</option>
          </select>
        </div>

        {pendingLoans.length > 0 && loanStatus === "all" && (
          <p className="rounded-2xl bg-amber-50 dark:bg-amber-950 px-4 py-3 text-sm font-bold text-amber-800 dark:text-amber-300">
            {pendingLoans.length}{" "}
            {pendingLoans.length === 1 ? "loan is" : "loans are"} waiting for
            approval.
          </p>
        )}

        {filteredLoans.length === 0 ? (
          <EmptyState
            title="No loans found"
            body="Try a different search or status filter."
          />
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {filteredLoans.map((loan) => {
              const account = accountById.get(loan.account_id);
              const busy = busyKey === `loan-${loan.id}`;
              const apr = Number(loan.interest_rate) * 100;
              return (
                <li
                  key={loan.id}
                  className={`min-w-0 rounded-3xl border bg-white dark:bg-slate-900 p-5 shadow-sm ${loan.status === "pending" ? "border-amber-300 dark:border-amber-700 ring-2 ring-amber-100 dark:ring-amber-900" : "border-slate-200 dark:border-slate-800"}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-slate-900 dark:text-slate-100">
                        {ownerName(loan.user_id)}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400">
                        {loan.purpose?.trim() || "No purpose given"}
                      </p>
                    </div>
                    <StatusBadge status={loan.status} />
                  </div>
                  <p className="mt-4 text-3xl font-extrabold text-slate-900 dark:text-slate-100">
                    {formatUsd(Number(loan.principal))}
                  </p>
                  <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Term</dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {loan.term_months} months
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">APR</dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {apr.toFixed(2)}%
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Monthly payment</dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {formatUsd(Number(loan.monthly_payment))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Outstanding</dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {formatUsd(Number(loan.outstanding_balance))}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    Applied {formatTxDateTime(loan.created_at)}
                    {account
                      ? `, pays into ${account.account_type} ending ${account.account_number.slice(-4)}`
                      : ""}
                    {loan.next_due_date
                      ? `, next due ${formatTxDate(loan.next_due_date)}`
                      : ""}
                  </p>

                  {loan.status === "pending" && (
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setConfirm({
                            title: "Approve this loan?",
                            body: `Approve ${formatUsd(Number(loan.principal))} for ${ownerName(loan.user_id)}. The money will be paid into their account straight away, and repayments will start next month.`,
                            confirmLabel: "Approve and pay out",
                            action: () =>
                              runAction(
                                `loan-${loan.id}`,
                                `Loan approved and paid to ${ownerName(loan.user_id)}.`,
                                () =>
                                  callRpc("approve_loan", {
                                    p_loan_id: loan.id,
                                  }),
                              ),
                          })
                        }
                        className={`${smallButtonClass} bg-teal-600 text-white hover:bg-teal-700`}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          setConfirm({
                            title: "Reject this loan?",
                            body: `Reject the ${formatUsd(Number(loan.principal))} application from ${ownerName(loan.user_id)}. They will get a notification.`,
                            confirmLabel: "Reject loan",
                            danger: true,
                            action: () =>
                              runAction(
                                `loan-${loan.id}`,
                                "Loan application rejected.",
                                () =>
                                  callRpc("reject_loan", {
                                    p_loan_id: loan.id,
                                  }),
                              ),
                          })
                        }
                        className={`${smallButtonClass} bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900`}
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  function renderCards() {
    if (!data) return null;
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchField
            id="admin-card-search"
            label="Search cards"
            value={cardSearch}
            onChange={setCardSearch}
            placeholder="Search customer or last 4 digits"
          />
          <label className="sr-only" htmlFor="admin-card-status">
            Filter cards by status
          </label>
          <select
            id="admin-card-status"
            value={cardStatus}
            onChange={(event) => setCardStatus(event.target.value)}
            className={selectClass}
          >
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="frozen">Frozen</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        {filteredCards.length === 0 ? (
          <EmptyState
            title="No cards found"
            body="Try a different search or status filter."
          />
        ) : (
          <ul className="grid gap-4 lg:grid-cols-2">
            {filteredCards.map((card) => {
              const account = accountById.get(card.account_id);
              const busy = busyKey === `card-${card.id}`;
              return (
                <li
                  key={card.id}
                  className="min-w-0 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-extrabold text-slate-900 dark:text-slate-100">
                        {ownerName(card.user_id)}
                      </p>
                      <p className="truncate text-sm text-slate-500 dark:text-slate-400 capitalize">
                        {card.card_type} card ending{" "}
                        {card.card_number.slice(-4)}
                      </p>
                    </div>
                    <StatusBadge status={card.status} />
                  </div>
                  <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Spending limit</dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {formatUsd(Number(card.spending_limit))}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 dark:text-slate-400">Expires</dt>
                      <dd className="font-bold text-slate-800 dark:text-slate-100">
                        {String(card.expiry_month).padStart(2, "0")}/
                        {card.expiry_year}
                      </dd>
                    </div>
                  </dl>
                  <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                    {account
                      ? `Linked to ${account.account_type} ending ${account.account_number.slice(-4)}`
                      : "Linked account not found"}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {card.status === "active" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => askCardStatus(card, "frozen")}
                        className={`${smallButtonClass} bg-sky-50 dark:bg-sky-950 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900`}
                      >
                        <Lock className="h-4 w-4" /> Freeze card
                      </button>
                    )}
                    {card.status === "frozen" && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => askCardStatus(card, "active")}
                        className={`${smallButtonClass} bg-teal-50 dark:bg-teal-950 text-teal-700 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-900`}
                      >
                        <Unlock className="h-4 w-4" /> Unfreeze card
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    );
  }

  function renderTransactions() {
    return (
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchField
            id="admin-tx-search"
            label="Search transactions"
            value={txSearch}
            onChange={setTxSearch}
            placeholder="Search by description"
          />
          <label className="sr-only" htmlFor="admin-tx-type">
            Filter transactions by type
          </label>
          <select
            id="admin-tx-type"
            value={txType}
            onChange={(event) =>
              setTxType(event.target.value as "all" | TransactionType)
            }
            className={selectClass}
          >
            <option value="all">All types</option>
            {TRANSACTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {TRANSACTION_LABELS[type]}
              </option>
            ))}
          </select>
        </div>

        {txError && (
          <ErrorBanner
            message={txError}
            onRetry={() => void loadTransactions(true, 0)}
          />
        )}

        {txLoading && txRows.length === 0 ? (
          <SkeletonRows rows={3} />
        ) : txRows.length === 0 ? (
          <EmptyState
            title="No transactions found"
            body="Try a different description search or type filter."
          />
        ) : (
          <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-2 shadow-sm">
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {txRows.map((tx) => {
                const account = accountById.get(tx.account_id);
                return (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    accountName={`${ownerName(tx.user_id)}${account ? `, ${accountLabel(account)}` : ""}`}
                  />
                );
              })}
            </ul>
          </section>
        )}

        {txHasMore && (
          <div className="text-center">
            <button
              type="button"
              disabled={txLoading}
              onClick={() => void loadTransactions(false, txRows.length)}
              className={secondaryButtonClass}
            >
              {txLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Load more
            </button>
          </div>
        )}
      </div>
    );
  }

  const currentTab = TABS.find((item) => item.id === tab) ?? TABS[0];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex min-h-16 max-w-7xl items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setNavOpen(true)}
              aria-label="Open admin navigation menu"
              aria-expanded={navOpen}
              aria-controls="admin-side-nav"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-violet-50 dark:bg-violet-950 text-violet-700 dark:text-violet-300 shadow-sm transition hover:bg-violet-100 dark:hover:bg-violet-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
            >
              <Menu className="h-6 w-6" />
              {pendingLoans.length > 0 && (
                <span className="sr-only">
                  {pendingLoans.length} loans waiting for approval
                </span>
              )}
            </button>
          ) : (
            <Logo />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-tight font-extrabold text-slate-900 dark:text-slate-100 sm:text-lg">
              Admin panel
            </p>
            {isAdmin && (
              <p className="truncate text-xs font-semibold text-slate-500 dark:text-slate-400 sm:text-sm">
                {currentTab.label}
                {user?.email ? `, signed in as ${user.email}` : ""}
              </p>
            )}
          </div>
          {isAdmin && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void loadData()}
              aria-label="Refresh admin data"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-white dark:bg-slate-900 px-3 py-2 text-sm font-bold text-violet-700 dark:text-violet-300 shadow-sm ring-1 ring-slate-200 dark:ring-slate-800 transition hover:bg-violet-50 dark:hover:bg-violet-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
            >
              <RefreshCw
                className={`h-4 w-4 ${loading ? "animate-spin" : ""}`}
              />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          )}
        </div>
      </header>

      {isAdmin && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setNavOpen(false)}
            className={`fixed inset-0 z-50 bg-slate-950/50 transition-opacity duration-300 ${
              navOpen
                ? "pointer-events-auto opacity-100"
                : "pointer-events-none opacity-0"
            }`}
          />
          <aside
            id="admin-side-nav"
            role="dialog"
            aria-modal="true"
            aria-label="Admin navigation"
            aria-hidden={!navOpen}
            className={`fixed inset-y-0 left-0 z-[60] flex w-[85vw] max-w-xs flex-col bg-white dark:bg-slate-900 shadow-2xl transition-[transform,visibility] duration-300 ease-out ${
              navOpen
                ? "visible translate-x-0"
                : "invisible -translate-x-full"
            }`}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-4 py-3">
              <Logo />
              <button
                ref={navCloseRef}
                type="button"
                onClick={() => setNavOpen(false)}
                aria-label="Close admin navigation menu"
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 transition hover:bg-slate-200 dark:hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="px-5 pt-4 text-xs font-extrabold tracking-wide text-slate-500 dark:text-slate-400 uppercase">
              Admin panel
            </p>
            <nav
              aria-label="Admin sections"
              className="flex-1 space-y-1 overflow-y-auto px-3 py-3"
            >
              {NAV_CATEGORIES.map((category) => (
                <div key={category.label} className="pt-3 first:pt-0">
                  <p className="px-4 pb-1 text-[11px] font-extrabold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                    {category.label}
                  </p>
                  <div className="space-y-1">
                    {category.tabs.map(({ id, label, icon: Icon }) => {
                      const active = tab === id;
                      const badge =
                        id === "loans"
                          ? pendingLoans.length
                          : (navBadges[id] ?? 0);
                      return (
                        <button
                          key={id}
                    type="button"
                    onClick={() => {
                      setTab(id);
                      setNavOpen(false);
                    }}
                    aria-current={active ? "page" : undefined}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-extrabold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 ${
                      active
                        ? "nova-gradient text-white shadow-lg shadow-violet-600/25"
                        : "text-slate-700 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950 hover:text-violet-700 dark:hover:text-violet-300"
                    }`}
                  >
                    <Icon className="h-5 w-5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">{label}</span>
                          {badge > 0 && (
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                                active
                                  ? "bg-white dark:bg-slate-900 text-violet-700 dark:text-violet-300"
                                  : "bg-amber-100 dark:bg-amber-900 text-amber-800 dark:text-amber-300"
                              }`}
                            >
                              {badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            <div className="space-y-1 border-t border-slate-100 dark:border-slate-800 px-3 py-3">
              <Link
                to="/app"
                onClick={() => setNavOpen(false)}
                className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm font-extrabold text-violet-700 dark:text-violet-300 transition hover:bg-violet-50 dark:hover:bg-violet-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
              >
                <ArrowLeft className="h-5 w-5 shrink-0" />
                Back to dashboard
              </Link>
              <button
                type="button"
                onClick={() => {
                  setNavOpen(false);
                  void signOut();
                }}
                className="flex min-h-12 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-extrabold text-slate-700 dark:text-slate-300 transition hover:bg-rose-50 dark:hover:bg-rose-950 hover:text-rose-700 dark:hover:text-rose-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600"
              >
                <LogOut className="h-5 w-5 shrink-0" />
                Sign out
              </button>
            </div>
          </aside>
        </>
      )}

      <main className="mx-auto max-w-7xl px-4 pt-6 pb-16 sm:px-6 lg:px-8">
        {!isAdmin ? (
          <div className="rounded-3xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950 p-8 text-center sm:p-10">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-300" />
            <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-slate-100">
              Admins only
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600 dark:text-slate-300">
              This area needs the{" "}
              <code className="rounded bg-white dark:bg-slate-900 px-1.5 py-0.5 font-mono text-xs">
                admin
              </code>{" "}
              role in the database. Grant it with the SQL snippet in the
              README: it is enforced by row-level security, not just hidden
              in the UI.
            </p>
          </div>
        ) : (
          <>
            <h1 className="sr-only">Admin panel, {currentTab.label}</h1>
            {success && <SuccessBanner>{success}</SuccessBanner>}
            {actionError && <ErrorBanner message={actionError} />}
            {loadError && (
              <ErrorBanner
                message={loadError}
                onRetry={() => void loadData()}
              />
            )}

            <div className="mt-6">
              {tab === "loan-plans" ? (
                <LoanPlansAdmin />
              ) : tab === "savings-plans" ? (
                <SavingsPlansAdmin />
              ) : tab === "faqs" ? (
                <FaqsAdmin />
              ) : tab === "newsletter" ? (
                <NewsletterAdmin />
              ) : tab === "wallets" ? (
                <WalletsAdmin />
              ) : tab === "payment-links" ? (
                <PaymentLinksAdmin />
              ) : tab === "bill-payments" ? (
                <BillPaymentsAdmin />
              ) : tab === "dps" ? (
                <DpsAdmin />
              ) : tab === "fdr" ? (
                <FdrAdmin />
              ) : tab === "rewards" ? (
                <RewardsAdmin />
              ) : tab === "business-accounts" ? (
                <BusinessAccountsAdmin />
              ) : tab === "support" ? (
                <SupportAdmin />
              ) : tab === "id-verification" ? (
                <IdVerificationAdmin />
              ) : tab === "notifications" ? (
                <NotificationsAdmin />
              ) : loading && !data ? (
                <SkeletonRows rows={4} />
              ) : !data ? (
                <EmptyState
                  title="Admin data could not load"
                  body="Check the error above, then refresh the panel."
                />
              ) : tab === "overview" ? (
                renderOverview()
              ) : tab === "users" ? (
                renderUsers()
              ) : tab === "accounts" ? (
                renderAccounts()
              ) : tab === "loans" ? (
                renderLoans()
              ) : tab === "cards" ? (
                renderCards()
              ) : (
                renderTransactions()
              )}
            </div>
          </>
        )}
      </main>

      {confirm && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 p-4 sm:items-center"
          role="presentation"
          onClick={() => {
            if (!confirmBusy) setConfirm(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-confirm-title"
            className="w-full max-w-md rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-2xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="admin-confirm-title"
              className="text-xl font-extrabold text-slate-900 dark:text-slate-100"
            >
              {confirm.title}
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
              {confirm.body}
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setConfirm(null)}
                className={secondaryButtonClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void handleConfirm()}
                className={
                  confirm.danger
                    ? "inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-rose-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-rose-600/25 transition hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                    : primaryButtonClass
                }
              >
                {confirmBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
