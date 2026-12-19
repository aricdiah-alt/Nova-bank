import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeftRight,
  Bell,
  ChartPie,
  CreditCard,
  FileText,
  History,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  ReceiptText,
  Settings,
  ShieldCheck,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import Logo from "./Logo";
import { useAuth } from "../lib/auth";
import { supabase } from "../lib/supabase";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  adminOnly?: boolean;
}

interface NavSection {
  heading: string;
  items: NavItem[];
}

/**
 * Sidebar navigation, grouped in sections. To add a section or link later,
 * add an entry here and a matching route in App.tsx.
 */
const NAV_SECTIONS: NavSection[] = [
  {
    heading: "Overview",
    items: [
      { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
      { to: "/app/wallet", label: "All wallet", icon: Wallet },
      { to: "/app/transactions", label: "Transaction", icon: ReceiptText },
      { to: "/app/statement", label: "Statement", icon: FileText },
      { to: "/app/portfolio", label: "Portfolio", icon: ChartPie },
    ],
  },
  {
    heading: "Banking",
    items: [
      { to: "/app/transfer", label: "Transfer", icon: ArrowLeftRight },
      { to: "/app/cards", label: "Cards", icon: CreditCard },
      { to: "/app/loans", label: "Loans", icon: Landmark },
    ],
  },
  {
    heading: "Account",
    items: [
      { to: "/app/settings", label: "Settings", icon: Settings },
      { to: "/admin", label: "Admin", icon: ShieldCheck, adminOnly: true },
    ],
  },
];

/** Quick buttons pinned to the bottom on mobile. */
const BOTTOM_NAV: NavItem[] = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/wallet", label: "Wallet", icon: Wallet },
  { to: "/app/transfer", label: "Transfer", icon: ArrowLeftRight },
  { to: "/app/cards", label: "Cards", icon: CreditCard },
  { to: "/app/transactions", label: "History", icon: History },
];

export default function AppShell() {
  const { user, isAdmin, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Close the drawer whenever the route changes.
  useEffect(() => {
    setNavOpen(false);
  }, [location.pathname]);

  // Escape closes, body scroll locks, focus moves into the drawer.
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setNavOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [navOpen]);

  // Unread notification count for the header bell.
  useEffect(() => {
    if (!supabase || !user) return;
    let cancelled = false;
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("is_read", false)
      .then(({ count }) => {
        if (!cancelled) setUnread(count ?? 0);
      });
    return () => {
      cancelled = true;
    };
  }, [user, location.pathname]);

  async function handleSignOut() {
    await signOut();
    navigate("/");
  }

  const displayName =
    (user?.user_metadata?.full_name as string | undefined) ?? user?.email;

  const linkClass = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
      isActive
        ? "nova-gradient text-white shadow-lg shadow-violet-600/25"
        : "text-slate-600 hover:bg-violet-50 hover:text-violet-700"
    }`;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Slim top header with hamburger */}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="app-side-nav"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 transition hover:bg-violet-50 hover:text-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-300"
          >
            <Menu className="h-6 w-6" />
          </button>
          <Logo />
          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <span
              className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm"
              aria-label={
                unread > 0
                  ? `${unread} unread notifications`
                  : "No unread notifications"
              }
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[11px] font-bold text-white">
                  {unread}
                </span>
              )}
            </span>
            <div className="hidden min-w-0 text-right sm:block">
              <p className="max-w-44 truncate text-sm font-semibold text-slate-800">
                {displayName}
              </p>
              <p className="max-w-44 truncate text-xs text-slate-500">
                {user?.email}
              </p>
            </div>
          </div>
        </div>
      </header>

      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={() => setNavOpen(false)}
        className={`fixed inset-0 z-30 bg-slate-900/50 transition-opacity duration-300 print:hidden ${
          navOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* Side navigation drawer */}
      <aside
        id="app-side-nav"
        role="dialog"
        aria-modal="true"
        aria-label="Navigation menu"
        className={`fixed inset-y-0 left-0 z-40 flex w-[85vw] max-w-80 flex-col bg-white shadow-2xl transition-transform duration-300 print:hidden ${
          navOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{ visibility: navOpen ? "visible" : "hidden" }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <Logo />
          <button
            ref={closeRef}
            type="button"
            onClick={() => setNavOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 transition hover:bg-violet-50 hover:text-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-300"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-4">
          {NAV_SECTIONS.map((section) => {
            const items = section.items.filter(
              (item) => !item.adminOnly || isAdmin,
            );
            if (items.length === 0) return null;
            return (
              <div key={section.heading} className="mb-6 last:mb-2">
                <p className="px-4 pb-2 text-[11px] font-extrabold tracking-widest text-slate-400 uppercase">
                  {section.heading}
                </p>
                <div className="flex flex-col gap-1.5">
                  {items.map(({ to, label, icon: Icon, end }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={end}
                      className={linkClass}
                      onClick={() => setNavOpen(false)}
                    >
                      <Icon className="h-5 w-5 shrink-0" />
                      {label}
                    </NavLink>
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="rounded-2xl bg-slate-50 p-4">
            <p className="truncate text-sm font-semibold text-slate-800">
              {displayName}
            </p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-rose-600 hover:text-rose-700 focus:outline-none focus:ring-2 focus:ring-rose-200"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
          <p className="mt-3 text-center text-[11px] text-slate-400">
            Nova Bank. Your money, in dollars.
          </p>
        </div>
      </aside>

      <main className="mx-auto max-w-5xl px-5 pt-6 pb-28 lg:px-10 lg:pt-10 lg:pb-12">
        <Outlet />
      </main>

      {/* Mobile bottom quick nav */}
      <nav
        aria-label="Quick actions"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur lg:hidden print:hidden"
      >
        {BOTTOM_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold ${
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
