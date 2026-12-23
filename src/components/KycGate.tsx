import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Clock3, Loader2, ShieldCheck, ShieldX } from "lucide-react";
import { useAuth } from "../lib/auth";
import {
  KYC_ID_VERIFICATION_PATH,
  fetchKycStatus,
  type KycStatus,
} from "../lib/kyc";
import { primaryButtonClass, secondaryButtonClass } from "./banking";

/**
 * KYC gate for restricted features (loan application, DPS, FDR).
 * Status comes from the latest ID verification record and is checked
 * again on every open attempt, so an approval takes effect without
 * signing in again. Admins acting as customers need KYC too.
 */
export function useKycStatus(): {
  status: KycStatus;
  loading: boolean;
  approved: boolean;
  refresh: () => Promise<KycStatus>;
} {
  const { user } = useAuth();
  const [status, setStatus] = useState<KycStatus>("unknown");
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<KycStatus> => {
    if (!user) {
      setStatus("unknown");
      setLoading(false);
      return "unknown";
    }
    try {
      const next = await fetchKycStatus(user.id);
      setStatus(next);
      return next;
    } catch {
      setStatus("unknown");
      return "unknown";
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { status, loading, approved: status === "approved", refresh };
}

const COPY: Record<
  Exclude<KycStatus, "approved">,
  { title: string; body: string; action: string }
> = {
  none: {
    title: "Complete your KYC first",
    body: "This feature is restricted until your identity is verified. Complete your KYC (ID verification) and you can continue straight away once it is approved.",
    action: "Complete KYC",
  },
  pending: {
    title: "Your KYC is being reviewed",
    body: "Your ID verification is pending review. This feature unlocks as soon as it is approved. There is nothing else you need to do right now.",
    action: "View verification status",
  },
  rejected: {
    title: "Your KYC was not approved",
    body: "We could not verify your ID details, so this feature is restricted. Check your details against your ID and submit them again.",
    action: "Resubmit ID verification",
  },
  unknown: {
    title: "We could not check your KYC",
    body: "Your verification status could not be loaded, so this feature stays restricted for now. Check your ID verification page, then try again.",
    action: "Open ID verification",
  },
};

/** Prompt shown instead of the restricted form when KYC is not approved. */
export function KycPrompt({
  status,
  feature,
}: {
  status: KycStatus;
  feature: string;
}) {
  if (status === "approved") return null;
  const copy = COPY[status];
  const Icon = status === "pending" ? Clock3 : status === "rejected" ? ShieldX : ShieldCheck;
  return (
    <section
      role="alert"
      className="mt-6 rounded-3xl border border-amber-200 bg-amber-50 p-5 shadow-sm dark:border-amber-900 dark:bg-amber-950 sm:p-6"
    >
      <div className="flex items-start gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-900 dark:text-amber-300">
          <Icon className="h-6 w-6" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-slate-100">
            {copy.title}
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            {feature} {copy.body}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link to={KYC_ID_VERIFICATION_PATH} className={primaryButtonClass}>
              {copy.action}
            </Link>
            <Link to="/app/support" className={secondaryButtonClass}>
              Contact support
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function KycChecking() {
  return (
    <p className="mt-6 flex items-center gap-2 text-sm font-semibold text-slate-500 dark:text-slate-400">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      Checking your KYC status...
    </p>
  );
}
