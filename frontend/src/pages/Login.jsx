/**
 * Login screen.
 *
 * Doubles as the pitch's opening slide: the left panel states the product
 * promise, the right panel has one-click demo accounts so a prospect (or a
 * jury) never has to type credentials.
 */
import { useEffect, useState } from "react";
import { Navigate, Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";
import { HOME_BY_ROLE } from "../lib/format.js";
import { AlertIcon, CheckIcon, RouteIcon, SparkIcon, TruckIcon, UsersIcon } from "../components/icons.jsx";
import { LogoMark } from "../components/Logo.jsx";
import { Button, Field, Spinner } from "../components/ui.jsx";

const DEMO_ACCOUNTS = [
  {
    role: "Admin",
    email: "admin@orkestr.dz",
    name: "Amina Benali",
    detail: "Full control: people, fleet, planning weights",
    icon: UsersIcon,
  },
  {
    role: "Dispatcher",
    email: "dispatcher@orkestr.dz",
    name: "Yacine Haddad",
    detail: "Daily orders and the planning board",
    icon: SparkIcon,
  },
  {
    role: "Driver",
    email: "karim@orkestr.dz",
    name: "Karim Zeroual",
    detail: "Own deliveries, availability, compliance",
    icon: TruckIcon,
  },
];

const PASSWORD = "orkestr123";

const HIGHLIGHTS = [
  "Deadline-first, priority-weighted assignment",
  "Vehicle capacity + legal daily hours + availability",
  "Side-by-side comparison with a FIFO baseline",
];

export default function Login() {
  const { login, isAuthenticated, role, booting } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    document.title = "Sign in · Orkestr";
  }, []);

  if (booting) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-950 text-slate-400">
        <Spinner className="h-6 w-6" />
      </div>
    );
  }

  if (isAuthenticated) {
    const target = location.state?.from || HOME_BY_ROLE[role] || "/";
    return <Navigate to={target} replace />;
  }

  const submit = async (e, override) => {
    e?.preventDefault();
    const creds = override || { email, password };
    setError(null);
    setSubmitting(true);
    try {
      const session = await login(creds.email, creds.password);
      navigate(HOME_BY_ROLE[session.role] || "/", { replace: true });
    } catch (err) {
      setError(err.message || "Unable to sign in");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-slate-950 lg:grid-cols-[1.05fr_1fr]">
      {/* ---------------------------------------------------------- pitch panel */}
      <div className="relative hidden overflow-hidden p-10 lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-70"
          style={{
            background:
              "radial-gradient(1000px 520px at 15% 8%, rgba(11,99,88,0.55), transparent 60%), radial-gradient(800px 420px at 85% 90%, rgba(232,163,61,0.22), transparent 60%)",
          }}
        />
        <div className="relative">
          <div className="flex items-center gap-3">
            <LogoMark className="h-11 w-11 shadow-lg shadow-brand-900/40" />
            <div>
              <p className="text-lg font-bold tracking-tight text-white">Orkestr</p>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-brand-300">
                Fleet planning
              </p>
            </div>
          </div>

          <h1 className="mt-14 max-w-lg text-4xl font-bold leading-[1.15] tracking-tight text-white">
            Every order on time, with the fleet you already own.
          </h1>
          <p className="mt-4 max-w-md text-sm leading-relaxed text-slate-300">
            Orkestr turns a pile of commands into a 1–7 day plan that respects deadlines,
            priorities, vehicle capacity, legal driving hours and each driver's availability —
            then shows exactly why every order went where it did.
          </p>

          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map((h) => (
              <li key={h} className="flex items-center gap-2.5 text-sm text-slate-200">
                <span className="grid h-5 w-5 place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
                  <CheckIcon className="h-3 w-3" />
                </span>
                {h}
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-500">
          University Lean Startup MVP · private fleet logistics · demo build
        </p>
      </div>

      {/* ------------------------------------------------------------- form side */}
      <div className="flex items-center justify-center bg-surface-light px-5 py-10 dark:bg-surface-dark">
        <div className="w-full max-w-md">
          <Link
            to="/"
            className="mb-6 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand-700 dark:text-slate-400 dark:hover:text-brand-300"
          >
            ← Retour au site
          </Link>

          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white">
              <RouteIcon className="h-5 w-5" />
            </span>
            <p className="text-lg font-bold text-slate-900 dark:text-white">Orkestr</p>
          </div>

          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Sign in
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Use a demo account below, or type your credentials.
          </p>

          <form onSubmit={submit} className="mt-6 space-y-4">
            <Field label="Email">
              <input
                type="email"
                className="input"
                autoComplete="username"
                placeholder="you@company.dz"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </Field>

            <Field label="Password">
              <input
                type="password"
                className="input"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </Field>

            {error && (
              <p className="flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                <AlertIcon className="h-3.5 w-3.5 shrink-0" /> {error}
              </p>
            )}

            <Button type="submit" size="lg" className="w-full" disabled={submitting}>
              {submitting ? <Spinner className="h-4 w-4" /> : "Sign in"}
            </Button>
          </form>

          <div className="mt-8">
            <div className="mb-3 flex items-center gap-3">
              <span className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Demo accounts
              </span>
              <span className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
            </div>

            <div className="space-y-2">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  onClick={() => submit(null, { email: account.email, password: PASSWORD })}
                  disabled={submitting}
                  className="group flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-left transition hover:border-brand-300 hover:shadow-sm disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-brand-700"
                >
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-400">
                    <account.icon className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                        {account.role}
                      </span>
                      <span className="truncate text-[11px] text-slate-400">{account.name}</span>
                    </span>
                    <span className="block truncate text-[11px] text-slate-500 dark:text-slate-400">
                      {account.detail}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500 transition group-hover:bg-brand-50 group-hover:text-brand-600 dark:bg-slate-800 dark:text-slate-400">
                    Use
                  </span>
                </button>
              ))}
            </div>

            <p className="mt-4 text-center text-[11px] text-slate-400">
              All demo accounts use the password{" "}
              <code className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {PASSWORD}
              </code>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
