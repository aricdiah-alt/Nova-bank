import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  CreditCard,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import Logo from "./Logo";
import { useAuth } from "../lib/auth";

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/accounts", label: "Accounts", icon: Wallet, end: false },
  { to: "/app/transfer", label: "Transfer", icon: ArrowLeftRight, end: false },
  { to: "/app/cards", label: "Cards", icon: CreditCard, end: false },
  { to: "/app/loans", label: "Loans", icon: Landmark, end: false },
  { to: "/app/history", label: "History", icon: History, end: false },
  { to: "/app/settings", label: "Settings", icon: Settings, end: false },
];

export default function AppShell() {
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();

  async function handleSignOut() {
    await signOut();
    navigate("/");
  }

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition ${
      isActive
        ? "nova-gradient text-white shadow-lg shadow-violet-600/25"
        : "text-slate-600 hover:bg-violet-50 hover:text-violet-700"
    }`;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 hidden w-72 flex-col border-r border-slate-200 bg-white p-6 lg:flex">
        <Logo />
        <nav className="mt-10 flex flex-1 flex-col gap-1.5">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={linkClass}>
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
          {isAdmin && (
            <NavLink to="/admin" className={linkClass}>
              <ShieldCheck className="h-5 w-5" />
              Admin
            </NavLink>
          )}
        </nav>
        <div className="rounded-2xl bg-slate-50 p-4">
          <p className="truncate text-sm font-semibold text-slate-800">
            {user?.user_metadata?.full_name ?? user?.email}
          </p>
          <p className="truncate text-xs text-slate-500">{user?.email}</p>
          <button
            onClick={handleSignOut}
            className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-rose-600 hover:text-rose-700"
          >
            <LogOut className="h-4 w-4" /> Sign out
          </button>
        </div>
        <p className="mt-4 text-center text-[11px] text-slate-400">
          Nova Bank demo — simulated USD, no real money.
        </p>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/90 px-5 py-3 backdrop-blur lg:hidden">
        <Logo />
        <button
          onClick={handleSignOut}
          aria-label="Sign out"
          className="rounded-full p-2 text-rose-600 hover:bg-rose-50"
        >
          <LogOut className="h-5 w-5" />
        </button>
      </header>

      <main className="mx-auto max-w-5xl px-5 pt-6 pb-28 lg:ml-72 lg:px-10 lg:pt-10 lg:pb-12">
        <Outlet />
      </main>

      {/* Mobile bottom nav */}
      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden">
        {NAV.slice(0, 5).map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold ${
                isActive ? "text-violet-700" : "text-slate-500"
              }`
            }
          >
            <Icon className="h-5 w-5" />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
