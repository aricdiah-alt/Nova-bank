import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ShieldAlert, UserSearch } from "lucide-react";
import Logo from "../components/Logo";
import { ErrorBanner, SkeletonRows } from "../components/banking";
import UserDetailPanel, {
  userErrorMessage,
} from "../components/admin/UserDetailPanel";
import { useAuth } from "../lib/auth";
import { requireSupabase } from "../lib/supabase";
import type {
  Account,
  BankCard,
  Beneficiary,
  Loan,
  Profile,
  Transaction,
  UserRole,
  Wallet,
  WalletType,
} from "../lib/types";

interface UserDetailData {
  profile: Profile;
  isAdminRole: boolean;
  accounts: Account[];
  cards: BankCard[];
  loans: Loan[];
  wallets: Wallet[];
  walletTypes: WalletType[];
  beneficiaries: Beneficiary[];
  recentTx: Transaction[];
}

/**
 * Dedicated admin page for one user at /admin/users/:userId. Shows all
 * information about the account and every admin action for it, reusing
 * UserDetailPanel. Admin guarded the same way as /admin; direct URL
 * refresh works because it loads by id from the route.
 */
export default function AdminUserDetail() {
  const { userId } = useParams();
  const navigate = useNavigate();
  const { isAdmin, loading: authLoading, user } = useAuth();
  const [data, setData] = useState<UserDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);

  const load = useCallback(async () => {
    if (!userId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    try {
      const supabase = requireSupabase();
      const profileRes = await supabase
        .from("profiles")
        .select("*")
        .eq("id", userId)
        .maybeSingle();
      if (profileRes.error) throw profileRes.error;
      if (!profileRes.data) {
        setData(null);
        setNotFound(true);
        return;
      }
      const [
        rolesRes,
        accountsRes,
        cardsRes,
        loansRes,
        walletsRes,
        walletTypesRes,
        beneficiariesRes,
        txRes,
      ] = await Promise.all([
        supabase.from("user_roles").select("*").eq("user_id", userId),
        supabase
          .from("accounts")
          .select("*")
          .eq("user_id", userId)
          .order("created_at"),
        supabase
          .from("cards")
          .select("*")
          .eq("user_id", userId)
          .order("created_at"),
        supabase
          .from("loans")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("wallets")
          .select("*")
          .eq("user_id", userId)
          .order("created_at"),
        supabase.from("wallet_types").select("*").order("sort_order"),
        supabase
          .from("beneficiaries")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false }),
        supabase
          .from("transactions")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1000),
      ]);
      const firstError = [
        rolesRes.error,
        accountsRes.error,
        cardsRes.error,
        loansRes.error,
        beneficiariesRes.error,
        txRes.error,
      ].find(Boolean);
      if (firstError) throw firstError;
      setData({
        profile: profileRes.data as Profile,
        isAdminRole: ((rolesRes.data as UserRole[] | null) ?? []).some(
          (role) => role.role === "admin",
        ),
        accounts: (accountsRes.data as Account[] | null) ?? [],
        cards: (cardsRes.data as BankCard[] | null) ?? [],
        loans: (loansRes.data as Loan[] | null) ?? [],
        // Wallets are optional before the wallet SQL phases run.
        wallets: walletsRes.error
          ? []
          : ((walletsRes.data as Wallet[] | null) ?? []),
        walletTypes: walletTypesRes.error
          ? []
          : ((walletTypesRes.data as WalletType[] | null) ?? []),
        beneficiaries: (beneficiariesRes.data as Beneficiary[] | null) ?? [],
        recentTx: (txRes.data as Transaction[] | null) ?? [],
      });
    } catch (err) {
      setLoadError(userErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (isAdmin) void load();
    else if (!authLoading) setLoading(false);
  }, [isAdmin, authLoading, load]);

  const displayName = data
    ? data.profile.full_name?.trim() || data.profile.email
    : "User";

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="mx-auto flex min-h-16 w-full max-w-5xl items-center gap-3 px-4 py-2 sm:px-6">
          <Logo />
          <div className="min-w-0 flex-1">
            <p className="truncate text-base leading-tight font-extrabold text-slate-900 sm:text-lg dark:text-slate-100">
              Admin panel
            </p>
            <p className="truncate text-xs font-semibold text-slate-500 sm:text-sm dark:text-slate-400">
              User account
            </p>
          </div>
          <Link
            to="/admin?tab=users"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-violet-50 px-3 py-2 text-sm font-bold text-violet-700 shadow-sm transition hover:bg-violet-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-600 sm:px-4 dark:bg-violet-950 dark:text-violet-300 dark:hover:bg-violet-900"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span className="hidden min-[420px]:inline">Back to users</span>
            <span className="min-[420px]:hidden">Users</span>
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl min-w-0 px-4 pt-6 pb-16 sm:px-6">
        {authLoading || (isAdmin && loading && !data) ? (
          <SkeletonRows rows={4} />
        ) : !isAdmin ? (
          <div className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-center sm:p-10 dark:border-rose-800 dark:bg-rose-950">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600 dark:text-rose-300" />
            <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-slate-100">
              Admins only
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600 dark:text-slate-300">
              This area needs the{" "}
              <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs dark:bg-slate-900">
                admin
              </code>{" "}
              role in the database. It is enforced by row-level security,
              not just hidden in the UI.
            </p>
          </div>
        ) : notFound ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-6 text-center sm:p-10 dark:border-slate-700 dark:bg-slate-900">
            <UserSearch className="mx-auto h-10 w-10 text-slate-400 dark:text-slate-500" />
            <h1 className="mt-3 text-xl font-extrabold text-slate-900 dark:text-slate-100">
              User not found
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm break-all text-slate-500 dark:text-slate-400">
              No Nova Bank user with ID {userId} exists. They may have been
              deleted.
            </p>
            <Link
              to="/admin?tab=users"
              className="nova-gradient mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 sm:w-auto"
            >
              <ArrowLeft className="h-4 w-4" /> Back to users
            </Link>
          </div>
        ) : loadError && !data ? (
          <ErrorBanner message={loadError} onRetry={() => void load()} />
        ) : data ? (
          <>
            <div className="min-w-0">
              <Link
                to="/admin?tab=users"
                className="inline-flex min-h-11 items-center gap-2 text-sm font-bold text-violet-700 hover:underline dark:text-violet-300"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" /> Back to users
              </Link>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight break-words text-slate-900 sm:text-3xl dark:text-slate-100">
                {displayName}
              </h1>
              <p className="mt-1 text-sm break-all text-slate-500 dark:text-slate-400">
                {data.profile.email}
              </p>
            </div>
            <div className="mt-5 min-w-0">
              <UserDetailPanel
                profile={data.profile}
                accounts={data.accounts}
                cards={data.cards}
                loans={data.loans}
                wallets={data.wallets}
                walletTypes={data.walletTypes}
                beneficiaries={data.beneficiaries}
                recentTx={data.recentTx}
                isAdminRole={data.isAdminRole}
                isSelf={data.profile.id === user?.id}
                onChanged={load}
                onDeleted={() => navigate("/admin?tab=users")}
              />
            </div>
          </>
        ) : null}
      </main>
    </div>
  );
}
