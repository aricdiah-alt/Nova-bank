import { Link } from "react-router-dom";
import { ShieldAlert } from "lucide-react";
import Logo from "../components/Logo";
import Placeholder from "./Placeholder";
import { useAuth } from "../lib/auth";

export default function Admin() {
  const { isAdmin } = useAuth();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-5 py-5 lg:px-8">
        <Logo />
        <Link to="/app" className="text-sm font-bold text-violet-700 hover:underline">
          Back to dashboard
        </Link>
      </header>
      <main className="mx-auto max-w-5xl px-5 pb-16 lg:px-8">
        {isAdmin ? (
          <Placeholder
            title="Admin panel"
            description="Phase 4 will add user and account management, loan approvals, balance adjustments and a full transaction view here. Your admin role is already recognised from the database."
          />
        ) : (
          <div className="rounded-3xl border border-rose-200 bg-rose-50 p-10 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-rose-600" />
            <h1 className="mt-3 text-xl font-extrabold text-slate-900">
              Admins only
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
              This area needs the <code className="rounded bg-white px-1.5 py-0.5 font-mono text-xs">admin</code> role
              in the database. Grant it with the SQL snippet in the README —
              it is enforced by row-level security, not just hidden in the UI.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
