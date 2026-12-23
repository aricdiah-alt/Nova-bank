import { Link, useLocation } from "react-router-dom";
import { Clock, LayoutDashboard, Wallet } from "lucide-react";
import {
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";

interface DepositPendingState {
  walletName?: string;
  walletCode?: string;
  network?: string | null;
  amount?: string;
  reference?: string;
}

/**
 * Shown after a customer submits an Add money payment.
 * The balance only credits once an admin approves the request.
 */
export default function DepositPending() {
  const location = useLocation();
  const state = (location.state ?? {}) as DepositPendingState;
  const hasDetails = Boolean(
    state.walletName || state.amount || state.reference,
  );

  return (
    <div className="mx-auto w-full max-w-xl">
      <section className="rounded-[2rem] border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-amber-100 dark:bg-amber-950">
          <Clock className="h-10 w-10 text-amber-600 dark:text-amber-300" />
        </div>

        <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
          Your payment is pending, waiting for approval. This usually
          takes a few minutes.
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          Your payment will be credited once Nova Bank admin approves
          it. You will get a notification either way.
        </p>

        {hasDetails && (
          <dl className="mt-7 space-y-3 rounded-3xl bg-slate-50 p-5 text-left dark:bg-slate-800/70">
            {state.walletName && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  Wallet
                </dt>
                <dd className="text-right font-bold text-slate-900 dark:text-slate-100">
                  {state.walletName}
                  {state.walletCode ? ` (${state.walletCode})` : ""}
                  {state.network ? ` · ${state.network}` : ""}
                </dd>
              </div>
            )}
            {state.amount && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  Amount
                </dt>
                <dd className="font-bold text-slate-900 dark:text-slate-100">
                  {state.amount}
                </dd>
              </div>
            )}
            {state.reference && (
              <div className="flex items-center justify-between gap-4">
                <dt className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                  Reference
                </dt>
                <dd className="font-bold text-slate-900 dark:text-slate-100">
                  {state.reference.slice(0, 8).toUpperCase()}
                </dd>
              </div>
            )}
            <div className="flex items-center justify-between gap-4">
              <dt className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                Status
              </dt>
              <dd>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                  <Clock className="h-3.5 w-3.5" /> Pending approval
                </span>
              </dd>
            </div>
          </dl>
        )}

        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Link to="/app" className={`${primaryButtonClass} w-full sm:w-auto`}>
            <LayoutDashboard className="h-5 w-5" /> Back to dashboard
          </Link>
          <Link
            to="/app/wallet"
            className={`${secondaryButtonClass} w-full sm:w-auto`}
          >
            <Wallet className="h-5 w-5" /> View my wallets
          </Link>
        </div>
      </section>
    </div>
  );
}
