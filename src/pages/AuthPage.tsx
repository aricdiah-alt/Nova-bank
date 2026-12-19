import { useEffect, useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import Logo from "../components/Logo";
import NotConfigured from "../components/NotConfigured";
import { useAuth } from "../lib/auth";
import {
  clearPendingNext,
  readPendingNext,
  safeInternalPath,
  storePendingNext,
} from "../lib/redirect";
import { supabase } from "../lib/supabase";

const REF_STORAGE_KEY = "nova-bank-ref";

/** Referral codes are uppercase alphanumeric; anything else is ignored. */
function normalizeRef(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase();
  return /^[A-Z0-9]{4,32}$/.test(code) ? code : null;
}

/**
 * Best effort: record who referred this member. Never blocks or breaks
 * the auth flow, and never overwrites an existing referred_by value.
 * Returns true when there is nothing left to retry.
 */
async function applyReferral(userId: string, ref: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("profiles")
      .update({ referred_by: ref })
      .eq("id", userId)
      .is("referred_by", null);
    return !error;
  } catch {
    return false;
  }
}

function storeRef(ref: string) {
  try {
    localStorage.setItem(REF_STORAGE_KEY, ref);
  } catch {
    // Storage may be unavailable; referral capture is best effort.
  }
}

function readStoredRef(): string | null {
  try {
    return normalizeRef(localStorage.getItem(REF_STORAGE_KEY));
  } catch {
    return null;
  }
}

function clearStoredRef() {
  try {
    localStorage.removeItem(REF_STORAGE_KEY);
  } catch {
    // Ignore; a stale code only retries a no-op update.
  }
}

export default function AuthPage({ mode }: { mode: "login" | "signup" }) {
  const { user, loading, configured, signIn, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const searchParams = new URLSearchParams(location.search);
  const refParam = normalizeRef(searchParams.get("ref"));
  // Intended destination after auth, for example a payment link the
  // visitor originally opened (/pay/:slug). Carried via ?next= from
  // PublicPay, via router state (next, or from ProtectedRoute), or via
  // localStorage when it had to survive email confirmation.
  const routeState = location.state as
    | { next?: unknown; from?: unknown }
    | null;
  const explicitNext =
    safeInternalPath(searchParams.get("next")) ??
    safeInternalPath(routeState?.next) ??
    safeInternalPath(routeState?.from);
  const destination = explicitNext ?? readPendingNext() ?? "/app";

  // Persist an explicit destination right away so it survives sign-up
  // email confirmation and the trip back through the confirmation link.
  useEffect(() => {
    if (explicitNext) storePendingNext(explicitNext);
  }, [explicitNext]);

  // Once signed in, the stored destination has done its job.
  useEffect(() => {
    if (user) clearPendingNext();
  }, [user]);

  // If a referral code was saved at sign-up (for example while waiting on
  // email confirmation), apply it as soon as a signed-in user lands here.
  useEffect(() => {
    if (!user) return;
    const pending = refParam ?? readStoredRef();
    if (!pending) return;
    let cancelled = false;
    applyReferral(user.id, pending).then((done) => {
      if (!cancelled && done) clearStoredRef();
    });
    return () => {
      cancelled = true;
    };
  }, [user, refParam]);

  if (!loading && user) {
    return <Navigate to={destination} replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === "signup") {
        // Persist the destination before sign-up so email confirmation
        // cannot lose it; it is cleared once the user lands there.
        if (destination !== "/app") storePendingNext(destination);
        const { hasSession } = await signUp(
          email.trim(),
          password,
          fullName.trim(),
          destination !== "/app" ? destination : null,
        );
        if (refParam) {
          // Save first so the code survives email confirmation, then apply
          // right away if sign-up already created a session.
          storeRef(refParam);
          const { data } = supabase
            ? await supabase.auth.getUser().catch(() => ({ data: { user: null } }))
            : { data: { user: null } };
          if (data.user && (await applyReferral(data.user.id, refParam))) {
            clearStoredRef();
          }
        }
        if (hasSession) {
          // Signed in right away: go straight back to where the visitor
          // was headed, for example the payment link they opened.
          clearPendingNext();
          navigate(destination, { replace: true });
          return;
        }
        setNotice(
          destination !== "/app"
            ? "Account created. Confirm your email using the link we sent, then log in and we will bring you back to complete your payment. Your checking account comes with a $10 welcome bonus, and your savings account starts at $0."
            : "Account created. If email confirmation is enabled in Supabase, confirm your email, then log in. Your checking account comes with a $10 welcome bonus, and your savings account starts at $0.",
        );
      } else {
        await signIn(email.trim(), password);
        const pending = refParam ?? readStoredRef();
        if (pending && supabase) {
          const { data } = await supabase.auth
            .getUser()
            .catch(() => ({ data: { user: null } }));
          if (data.user && (await applyReferral(data.user.id, pending))) {
            clearStoredRef();
          }
        }
        clearPendingNext();
        navigate(destination, { replace: true });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // Keep the destination (and referral code) when switching between
  // log in and sign up, so neither is lost halfway through.
  const switchParams = new URLSearchParams();
  if (destination !== "/app") switchParams.set("next", destination);
  if (refParam) switchParams.set("ref", refParam);
  const switchQuery = switchParams.toString();
  const loginHref = `/login${switchQuery ? `?${switchQuery}` : ""}`;
  const signupHref = `/signup${switchQuery ? `?${switchQuery}` : ""}`;

  const inputClass =
    "w-full rounded-2xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-3 text-slate-900 dark:text-slate-100 outline-none transition placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-violet-500 focus:ring-4 focus:ring-violet-100";

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="mx-auto w-full max-w-6xl px-5 py-5 lg:px-8">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        {!configured ? (
          <NotConfigured />
        ) : (
          <div className="w-full max-w-md rounded-[2rem] border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-xl shadow-violet-600/5">
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-slate-100">
              {mode === "signup" ? "Open your account" : "Welcome back"}
            </h1>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
              {mode === "signup"
                ? "Start with a $10 welcome bonus in checking."
                : "Log in to your Nova Bank dashboard."}
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              {mode === "signup" && (
                <div>
                  <label htmlFor="fullName" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Full name
                  </label>
                  <input
                    id="fullName"
                    required
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    className={inputClass}
                  />
                </div>
              )}
              <div>
                <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className={inputClass}
                />
              </div>
              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={8}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 8 characters"
                  className={inputClass}
                />
              </div>

              {error && (
                <p role="alert" className="rounded-2xl bg-rose-50 dark:bg-rose-950 px-4 py-3 text-sm font-medium text-rose-700 dark:text-rose-300">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="rounded-2xl bg-teal-50 dark:bg-teal-950 px-4 py-3 text-sm font-medium text-teal-800 dark:text-teal-300">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="nova-gradient flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
                {mode === "signup" ? "Create account" : "Log in"}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-600 dark:text-slate-300">
              {mode === "signup" ? (
                <>
                  Already have an account?{" "}
                  <Link to={loginHref} className="font-bold text-violet-700 dark:text-violet-300 hover:underline">
                    Log in
                  </Link>
                </>
              ) : (
                <>
                  New to Nova Bank?{" "}
                  <Link to={signupHref} className="font-bold text-violet-700 dark:text-violet-300 hover:underline">
                    Open an account
                  </Link>
                </>
              )}
            </p>
            <p className="mt-4 text-center text-xs text-slate-400 dark:text-slate-500">
              Your dollars, secured with row-level protection.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
