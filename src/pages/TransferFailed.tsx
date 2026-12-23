import { Link } from "react-router-dom";
import { LayoutDashboard, XCircle } from "lucide-react";
import {
  primaryButtonClass,
  secondaryButtonClass,
} from "../components/banking";
import SupportContact from "../components/SupportContact";

/**
 * Shown when a transfer cannot go through because an admin has turned
 * transfers off for this account (Phase 16). Contact support opens
 * the user's email app addressed to the admin-set support email,
 * which is also displayed for manual copying.
 */
export default function TransferFailed() {
  return (
    <div className="mx-auto w-full max-w-xl">
      <section className="rounded-[2rem] border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-rose-100 dark:bg-rose-950">
          <XCircle className="h-10 w-10 text-rose-600 dark:text-rose-300" />
        </div>

        <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
          Transaction failed. Please contact our customer support to
          resolve the issue on your account.
        </h1>
        <p className="mt-3 text-slate-600 dark:text-slate-300">
          No money was moved. Our support team can help you resolve this
          and get your transfers working again.
        </p>

        <div className="mt-8 flex flex-col items-center gap-3">
          <SupportContact
            subject="Transaction failed support request"
            body={
              "Hello Nova Bank support,\n\n" +
              "My transaction failed and I was asked to contact customer support to resolve the issue on my account.\n\n" +
              "Account email: \n" +
              "Transaction reference (if any): \n" +
              "Amount and recipient: \n\n" +
              "Please help me resolve this. Thank you."
            }
            buttonClassName={primaryButtonClass}
          />
          <Link to="/app" className={secondaryButtonClass}>
            <LayoutDashboard className="h-5 w-5" /> Back to dashboard
          </Link>
        </div>
      </section>
    </div>
  );
}
