import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import Logo from "../components/Logo";
import NotConfigured from "../components/NotConfigured";
import { useAuth } from "../lib/auth";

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

  if (!loading && user) {
    const from = (location.state as { from?: string } | null)?.from ?? "/app";
    return <Navigate to={from} replace />;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      if (mode === "signup") {
        await signUp(email.trim(), password, fullName.trim());
        setNotice(
          "Account created. If email confirmation is enabled in Supabase, confirm your email, then log in. Your demo checking ($2,500) and savings ($1,000) accounts are created automatically.",
        );
      } else {
        await signIn(email.trim(), password);
        navigate("/app");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  const inputClass =
    "w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-violet-500 focus:ring-4 focus:ring-violet-100";

  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="mx-auto w-full max-w-6xl px-5 py-5 lg:px-8">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        {!configured ? (
          <NotConfigured />
        ) : (
          <div className="w-full max-w-md rounded-[2rem] border border-slate-200 bg-white p-8 shadow-xl shadow-violet-600/5">
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900">
              {mode === "signup" ? "Open your demo account" : "Welcome back"}
            </h1>
            <p className="mt-2 text-sm text-slate-600">
              {mode === "signup"
                ? "Start with $2,500 in checking and $1,000 in savings — simulated USD."
                : "Log in to your Nova Bank demo dashboard."}
            </p>

            <form onSubmit={handleSubmit} className="mt-7 space-y-4">
              {mode === "signup" && (
                <div>
                  <label htmlFor="fullName" className="mb-1.5 block text-sm font-semibold text-slate-700">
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
                <label htmlFor="email" className="mb-1.5 block text-sm font-semibold text-slate-700">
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
                <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-slate-700">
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
                <p role="alert" className="rounded-2xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="rounded-2xl bg-teal-50 px-4 py-3 text-sm font-medium text-teal-800">
                  {notice}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="nova-gradient flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-5 w-5 animate-spin" />}
                {mode === "signup" ? "Create demo account" : "Log in"}
              </button>
            </form>

            <p className="mt-6 text-center text-sm text-slate-600">
              {mode === "signup" ? (
                <>
                  Already have an account?{" "}
                  <Link to="/login" className="font-bold text-violet-700 hover:underline">
                    Log in
                  </Link>
                </>
              ) : (
                <>
                  New to Nova Bank?{" "}
                  <Link to="/signup" className="font-bold text-violet-700 hover:underline">
                    Open a demo account
                  </Link>
                </>
              )}
            </p>
            <p className="mt-4 text-center text-xs text-slate-400">
              Demo only — simulated USD, no real money.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
