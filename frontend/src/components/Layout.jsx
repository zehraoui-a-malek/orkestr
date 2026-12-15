/**
 * App shell: role-aware sidebar + top bar.
 *
 * The navigation list is derived from the role, so a dispatcher never even
 * renders the "Users" or "Settings" links. ProtectedRoute and the API enforce
 * the same rule independently.
 */
import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { initials } from "../lib/format.js";
import Logo from "./Logo.jsx";
import NotificationBell from "./NotificationBell.jsx";
import ChatWidget, { DemoRequestModal } from "./ChatWidget.jsx";
import {
  BuildingIcon,
  CalendarIcon,
  LogoutIcon,
  MapPinIcon,
  MenuIcon,
  MoonIcon,
  PackageIcon,
  RouteIcon,
  ShieldIcon,
  SlidersIcon,
  SparkIcon,
  SunIcon,
  TrophyIcon,
  TruckIcon,
  UsersIcon,
  WrenchIcon,
  XIcon,
} from "./icons.jsx";

const NAV = {
  admin: [
    { to: "/admin", label: "Dashboard", icon: SparkIcon, end: true },
    { to: "/admin/live", label: "Live operations", icon: MapPinIcon },
    { to: "/admin/orders", label: "Orders", icon: PackageIcon },
    { to: "/admin/plan", label: "Planning board", icon: RouteIcon },
    { to: "/admin/issues", label: "Driver issues", icon: WrenchIcon },
    { to: "/admin/drivers", label: "Drivers", icon: UsersIcon },
    { to: "/admin/vehicles", label: "Vehicles", icon: TruckIcon },
    { to: "/admin/rewards", label: "Driver rewards", icon: TrophyIcon },
    { to: "/admin/providers", label: "Transport providers", icon: BuildingIcon },
    { to: "/admin/users", label: "Accounts", icon: ShieldIcon },
    { to: "/admin/settings", label: "Planning rules", icon: SlidersIcon },
  ],
  dispatcher: [
    { to: "/dispatcher", label: "Dashboard", icon: SparkIcon, end: true },
    { to: "/dispatcher/live", label: "Live operations", icon: MapPinIcon },
    { to: "/dispatcher/orders", label: "Orders", icon: PackageIcon },
    { to: "/dispatcher/plan", label: "Planning board", icon: RouteIcon },
    { to: "/dispatcher/issues", label: "Driver issues", icon: WrenchIcon },
  ],
  driver: [
    { to: "/driver", label: "My deliveries", icon: CalendarIcon, end: true },
  ],
};

const ROLE_LABEL = { admin: "Administrator", dispatcher: "Dispatcher", driver: "Driver" };

const THEME_KEY = "orkestr.theme";

function useTheme() {
  const [theme, setTheme] = useState(() => {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") return stored;
    return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

function Brand({ compact = false }) {
  return <Logo compact={compact} />;
}

export default function Layout() {
  const { role, user, logout } = useAuth();
  const [theme, toggleTheme] = useTheme();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  const items = NAV[role] || [];

  // Close the drawer on every navigation (mobile).
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const title = useMemo(() => {
    // Longest matching route wins, so /admin/orders beats /admin.
    const match = [...items]
      .filter((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)))
      .sort((a, b) => b.to.length - a.to.length)[0];
    return match?.label || "Orkestr";
  }, [items, location.pathname]);

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between px-5">
        <Brand />
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          aria-label="Close navigation"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                isActive
                  ? "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"
                  : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
              }`
            }
          >
            <Icon className="h-[18px] w-[18px] shrink-0" />
            {label}
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-slate-200 p-3 dark:border-slate-800">
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {initials(user?.name || "")}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
              {user?.name}
            </p>
            <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
              {ROLE_LABEL[role] || role}
            </p>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            title="Sign out"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-rose-600 dark:hover:bg-slate-800"
          >
            <LogoutIcon className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-surface-light dark:bg-surface-dark">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-slate-200 bg-white lg:block dark:border-slate-800 dark:bg-surface-dark-raised">
        {sidebar}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div
            className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <aside className="absolute inset-y-0 left-0 w-64 animate-fade-up border-r border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-surface-dark-raised">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur sm:px-6 dark:border-slate-800 dark:bg-surface-dark-raised/85">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
            aria-label="Open navigation"
          >
            <MenuIcon className="h-5 w-5" />
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold text-slate-900 dark:text-slate-50">
              {title}
            </h1>
          </div>

          {(role === "admin" || role === "dispatcher") && <NotificationBell />}

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            className="rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            {theme === "dark" ? <SunIcon className="h-4 w-4" /> : <MoonIcon className="h-4 w-4" />}
          </button>
        </header>

        <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>

      <ChatWidget onRequestDemo={() => setDemoOpen(true)} />
      <DemoRequestModal
        open={demoOpen}
        onClose={() => setDemoOpen(false)}
        source="in-app"
      />
    </div>
  );
}
