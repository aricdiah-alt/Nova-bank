import { Navigate, Outlet, useLocation } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useAuth } from "../lib/auth";
import NotConfigured from "./NotConfigured";

export default function ProtectedRoute() {
  const { user, loading, configured } = useAuth();
  const location = useLocation();

  if (!configured) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <NotConfigured />
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-violet-600 dark:text-violet-300" />
      </div>
    );
  }

  if (!user) {
    const from = `${location.pathname}${location.search}`;
    return (
      <Navigate
        to={`/login?next=${encodeURIComponent(from)}`}
        replace
        state={{ from }}
      />
    );
  }

  return <Outlet />;
}
