import { useEffect, useRef, useState } from "react";
import {
  Link,
  NavLink,
  Outlet,
  useLocation,
  useNavigate,
} from "react-router-dom";
import {
  ArrowLeftRight,
  ArrowUpFromLine,
  Bell,
  Briefcase,
  ChartPie,
  ChevronDown,
  CreditCard,
  FileText,
  Gift,
  Globe,
  History,
  IdCard,
  KeyRound,
  Landmark,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  ListChecks,
  LogOut,
  Menu,
  Moon,
  PiggyBank,
  PlusCircle,
  QrCode,
  Receipt,
  ReceiptText,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  UserRound,
  Users,
  Vault,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import Logo from "./Logo";
import SupportContact from "./SupportContact";
import UserAvatar from "./UserAvatar";
import { useAuth } from "../lib/auth";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  adminOnly?: boolean;
  /** Expandable dropdown group (Settings). */
  children?: NavItem[];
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
      { to: "/app/add-fund", label: "Add fund", icon: PlusCircle },
      { to: "/app/withdraw", label: "Withdraw", icon: ArrowUpFromLine },
      { to: "/app/bulk-payment", label: "Bulk payment", icon: Layers },
      { to: "/app/fx-tools", label: "FX tools", icon: Globe },
      { to: "/app/cards", label: "Cards", icon: CreditCard },
    ],
  },
  {
    heading: "Pay",
    items: [
      { to: "/app/pay-bill", label: "Pay bill", icon: Receipt },
      { to: "/app/scan-to-pay", label: "Scan to pay", icon: QrCode },
      { to: "/app/payment-links", label: "Payment links", icon: Link2 },
      { to: "/app/payment-made", label: "Payment made", icon: ListChecks },
    ],
  },
  {
    heading: "Grow",
    items: [
      { to: "/app/dps", label: "DPS", icon: PiggyBank },
      { to: "/app/fdr", label: "FDR", icon: Vault },
      { to: "/app/loans", label: "Loans", icon: Landmark },
    ],
  },
  {
    heading: "Earn",
    items: [
      { to: "/app/referral", label: "Referral", icon: Users },
      { to: "/app/reward", label: "Reward", icon: Gift },
    ],
  },
  {
    heading: "Account",
    items: [
      { to: "/app/business-account", label: "Business Account", icon: Briefcase },
      { to: "/app/support", label: "Support", icon: LifeBuoy },
      {
        to: "/app/settings",
        label: "Settings",
        icon: Settings,
        children: [
          { to: "/app/settings/profile", label: "Profile settings", icon: UserRound },
          { to: "/app/settings/password", label: "Change password", icon: KeyRound },
          { to: "/app/settings/security", label: "Security settings", icon: ShieldCheck },
          { to: "/app/settings/id-verification", label: "ID Verification", icon: IdCard },
          { to: "/app/settings/actions", label: "Action settings", icon: SlidersHorizontal },
          { to: "/app/settings/notifications", label: "Notifications", icon: Bell },
        ],
      },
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
  const { user, isAdmin, accountStatus, signOut, avatarUrl, avatarColour } =
    useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [navOpen, setNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Initial theme class is set before paint by the inline script in
  // index.html (saved choice, else system preference).
  const [dark, setDark] = useState(() =>
    document.documentElement.classList.contains("dark"),
  );
  const closeRef = useRef<HTMLButtonElement>(null);

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("nova-bank-theme", next ? "dark" : "light");
    } catch {
      // Storage unavailable; theme still applies for this session.
    }
  }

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
        : "text-slate-600 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950 hover:text-violet-700 dark:hover:text-violet-300"
    }`;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      {/* Slim top header with hamburger */}
      <header className="sticky top-0 z-20 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur print:hidden">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5 sm:px-5">
          <button
            type="button"
            onClick={() => setNavOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={navOpen}
            aria-controls="app-side-nav"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-700 dark:text-slate-300 transition hover:bg-violet-50 dark:hover:bg-violet-950 hover:text-violet-700 dark:hover:text-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-300"
          >
            <Menu className="h-6 w-6" />
          </button>
          <Logo />
          <div className="ml-auto flex min-w-0 items-center gap-2 sm:gap-3">
            <div className="hidden min-w-0 text-right sm:block">
              <p className="max-w-44 truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                {displayName}
              </p>
              <p className="max-w-44 truncate text-xs text-slate-500 dark:text-slate-400">
                {user?.email}
              </p>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={dark}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition hover:bg-violet-50 hover:text-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-300 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-violet-950 dark:hover:text-violet-300"
            >
              {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <Link
              to="/app/settings/profile"
              aria-label="Profile settings"
              className="shrink-0 rounded-full transition hover:opacity-95 focus:outline-none focus:ring-2 focus:ring-violet-300"
            >
              <UserAvatar
                url={avatarUrl}
                name={displayName}
                email={user?.email}
                colourId={avatarColour}
                className="h-11 w-11 ring-2 ring-violet-100 dark:ring-slate-800"
                textClassName="text-sm"
              />
            </Link>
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
        className={`fixed inset-y-0 left-0 z-40 flex w-[85vw] max-w-80 flex-col bg-white dark:bg-slate-900 shadow-2xl transition-transform duration-300 print:hidden ${
          navOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        style={{ visibility: navOpen ? "visible" : "hidden" }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 px-5 py-4">
          <Logo />
          <button
            ref={closeRef}
            type="button"
            onClick={() => setNavOpen(false)}
            aria-label="Close navigation menu"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-slate-600 dark:text-slate-300 transition hover:bg-violet-50 dark:hover:bg-violet-950 hover:text-violet-700 dark:hover:text-violet-300 focus:outline-none focus:ring-2 focus:ring-violet-300"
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
                <p className="px-4 pb-2 text-[11px] font-extrabold tracking-widest text-slate-400 dark:text-slate-500 uppercase">
                  {section.heading}
                </p>
                <div className="flex flex-col gap-1.5">
                  {items.map((item) => {
                    const { to, label, icon: Icon, end, children } = item;
                    if (children && children.length > 0) {
                      const childActive = children.some(
                        (child) => location.pathname === child.to,
                      );
                      const expanded = settingsOpen || childActive;
                      return (
                        <div key={to} className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            aria-expanded={expanded}
                            onClick={() => setSettingsOpen((open) => !open)}
                            className={`flex min-h-12 items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-violet-300 ${
                              childActive
                                ? "nova-gradient text-white shadow-lg shadow-violet-600/25"
                                : "text-slate-600 dark:text-slate-300 hover:bg-violet-50 dark:hover:bg-violet-950 hover:text-violet-700 dark:hover:text-violet-300"
                            }`}
                          >
                            <Icon className="h-5 w-5 shrink-0" />
                            <span className="flex-1">{label}</span>
                            <ChevronDown
                              className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
                            />
                          </button>
                          {expanded && (
                            <div className="ml-4 flex flex-col gap-1.5 border-l border-slate-200 pl-3 dark:border-slate-800">
                              {children.map((child) => {
                                const ChildIcon = child.icon;
                                return (
                                  <NavLink
                                    key={child.to}
                                    to={child.to}
                                    className={linkClass}
                                    onClick={() => setNavOpen(false)}
                                  >
                                    <ChildIcon className="h-5 w-5 shrink-0" />
                                    {child.label}
                                  </NavLink>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    }
                    return (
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
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 dark:border-slate-800 p-4">
          <div className="rounded-2xl bg-slate-50 dark:bg-slate-800 p-4">
            <div className="flex items-center gap-3">
              <UserAvatar
                url={avatarUrl}
                name={displayName}
                email={user?.email}
                colourId={avatarColour}
                className="h-11 w-11"
                textClassName="text-sm"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {displayName}
                </p>
                <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {user?.email}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-rose-600 dark:text-rose-300 hover:text-rose-700 dark:hover:text-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-200"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
          <p className="mt-3 text-center text-[11px] text-slate-400 dark:text-slate-500">
            Nova Bank. Your money, in dollars.
          </p>
        </div>
      </aside>

      <main className="mx-auto max-w-5xl px-5 pt-6 pb-28 lg:px-10 lg:pt-10 lg:pb-12">
        {!isAdmin &&
        accountStatus !== "active" &&
        location.pathname !== "/app/support" ? (
          <section className="mx-auto w-full max-w-xl rounded-[2rem] border border-slate-200 bg-white p-7 text-center shadow-sm sm:p-10 dark:border-slate-800 dark:bg-slate-900">
            <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-sky-100 dark:bg-sky-950">
              <ShieldCheck className="h-10 w-10 text-sky-600 dark:text-sky-300" />
            </div>
            <h1 className="mt-6 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl dark:text-slate-100">
              Your account is {accountStatus}
            </h1>
            <p className="mt-3 text-slate-600 dark:text-slate-300">
              Your Nova Bank account is {accountStatus}, so dashboard
              features are unavailable right now. Please contact our
              customer support to resolve the issue on your account.
            </p>
            <div className="mt-8 flex flex-col items-center gap-3">
              <SupportContact
                subject={`Account ${accountStatus} support request`}
                body={
                  "Hello Nova Bank support,\n\n" +
                  `My Nova Bank account is ${accountStatus} and I was asked to contact customer support to resolve the issue on my account.\n\n` +
                  "Account email: \n\n" +
                  "Please help me resolve this. Thank you."
                }
                buttonClassName="nova-gradient inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-6 py-3 font-bold text-white shadow-lg shadow-violet-600/25 transition hover:opacity-95"
              />
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full border border-slate-300 px-6 py-3 font-bold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <LogOut className="h-5 w-5" /> Sign out
              </button>
            </div>
          </section>
        ) : (
          <Outlet />
        )}
      </main>

      {/* Mobile bottom quick nav */}
      <nav
        aria-label="Quick actions"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur lg:hidden print:hidden"
      >
        {BOTTOM_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-semibold ${
                isActive ? "text-violet-700 dark:text-violet-300" : "text-slate-500 dark:text-slate-400"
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
