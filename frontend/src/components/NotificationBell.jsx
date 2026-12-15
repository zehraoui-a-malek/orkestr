/**
 * Notification bell for admins and dispatchers.
 *
 * It reads the same live snapshot as the map, so a compliance alert or a
 * driver-reported issue appears here without a refresh. Newest first.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLive } from "../context/LiveContext.jsx";
import { useAuth } from "../context/AuthContext.jsx";
import { BellIcon, AlertIcon, WrenchIcon, ShieldIcon, CheckIcon } from "./icons.jsx";
import { Badge } from "./ui.jsx";

function timeAgo(iso) {
  if (!iso) return "";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  return `${Math.round(minutes / 60)}h`;
}

export default function NotificationBell() {
  const { role } = useAuth();
  const { alerts, issues } = useLive();
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);
  const navigate = useNavigate();

  const items = useMemo(() => {
    const alertItems = alerts.map((alert) => ({
      key: alert.id,
      kind: "alert",
      title: alert.title,
      driver: alert.driverName,
      detail: alert.rule?.replaceAll("_", " "),
      severity: alert.severity,
      at: alert.createdAt,
    }));
    const issueItems = issues.map((issue) => ({
      key: issue.id,
      kind: "issue",
      title: issue.type?.replaceAll("_", " "),
      driver: issue.driverName,
      detail: issue.coversWholeDay ? "whole day affected" : `${issue.affectedOrders?.length ?? 0} order(s)`,
      severity: "issue",
      at: issue.reportedAt,
    }));
    return [...alertItems, ...issueItems].sort((a, b) =>
      String(b.at || "").localeCompare(String(a.at || ""))
    );
  }, [alerts, issues]);

  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event) => {
      if (boxRef.current && !boxRef.current.contains(event.target)) setOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const count = items.length;
  const livePath = role === "admin" ? "/admin/live" : "/dispatcher/live";

  return (
    <div className="relative" ref={boxRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        aria-label={`Notifications (${count})`}
        aria-expanded={open}
      >
        <BellIcon className="h-4 w-4" />
        {count > 0 && (
          <span className="absolute right-1 top-1 grid h-4 min-w-[16px] place-items-center rounded-full bg-alert-500 px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white dark:ring-surface-dark-raised">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 z-50 mt-2 w-[22rem] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-surface-dark-raised">
          <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5 dark:border-slate-800">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
              Notifications
            </p>
            <Badge tone={count ? "danger" : "neutral"}>{count} open</Badge>
          </div>

          <ul className="max-h-80 overflow-y-auto">
            {items.length === 0 && (
              <li className="px-3.5 py-6 text-center text-[11px] text-slate-400">
                Nothing to acknowledge.
              </li>
            )}
            {items.map((item) => (
              <li
                key={`${item.kind}-${item.key}`}
                className="flex items-start gap-2.5 border-b border-slate-100 px-3.5 py-2.5 last:border-b-0 dark:border-slate-800/70"
              >
                <span
                  className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full ${
                    item.kind === "issue"
                      ? "bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300"
                      : item.severity === "critical"
                        ? "bg-alert-100 text-alert-700 dark:bg-alert-950/60 dark:text-alert-400"
                        : "bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"
                  }`}
                >
                  {item.kind === "issue" ? (
                    <WrenchIcon className="h-3 w-3" />
                  ) : item.severity === "critical" ? (
                    <AlertIcon className="h-3 w-3" />
                  ) : (
                    <ShieldIcon className="h-3 w-3" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11px] font-semibold capitalize text-slate-800 dark:text-slate-100">
                    {item.title} · {item.driver}
                  </p>
                  <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                    {item.detail}
                  </p>
                </div>
                <span className="shrink-0 text-[10px] text-slate-400">{timeAgo(item.at)}</span>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={() => {
              setOpen(false);
              navigate(livePath);
            }}
            className="flex w-full items-center justify-center gap-1.5 border-t border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold text-brand-700 transition hover:bg-brand-50 dark:border-slate-800 dark:bg-slate-800/40 dark:text-brand-300 dark:hover:bg-brand-950/30"
          >
            <CheckIcon className="h-3 w-3" /> Open live operations
          </button>
        </div>
      )}
    </div>
  );
}
