/**
 * Live operations — the map, the driver detail panel, compliance alerts and
 * driver-reported issues, all fed by the same SSE snapshot.
 *
 * HONESTY: the positions are a simulation. There is no GPS device and no
 * telematics unit in this project. The backend plays the plan forward on a
 * demo clock; the badge on the map says so, and the README says it plainly.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../lib/api.js";
import { useAuth } from "../context/AuthContext.jsx";
import { useLive } from "../context/LiveContext.jsx";
import { clockTime, hoursLabel, initials, prettyDate } from "../lib/format.js";
import LiveMap from "../components/LiveMap.jsx";
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  GaugeIcon,
  InfoIcon,
  MapPinIcon,
  PackageIcon,
  PauseIcon,
  PlayIcon,
  RefreshIcon,
  ShieldIcon,
  TruckIcon,
  WrenchIcon,
  XIcon,
} from "../components/icons.jsx";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ProgressBar,
  useToast,
} from "../components/ui.jsx";
import { CountUp, Sparkline } from "../components/charts.jsx";

/* --------------------------------------------------------------- helpers */

const STATUS_META = {
  driving: { label: "Driving", dot: "bg-brand-500", tone: "brand" },
  resting: { label: "Resting", dot: "bg-accent-500", tone: "warning" },
  stopped: { label: "At a stop", dot: "bg-slate-400", tone: "neutral" },
  idle: { label: "Idle", dot: "bg-slate-300", tone: "neutral" },
  alert: { label: "Compliance alert", dot: "bg-alert-500", tone: "danger" },
};

const ISSUE_LABELS = {
  unavailable: "Unavailable today",
  sick: "Sick",
  vehicle_breakdown: "Vehicle breakdown",
  personal_emergency: "Personal emergency",
  other: "Other",
};

/** The live status a marker should show: movement wins over the log's lag. */
function statusOf(position, evaluation) {
  if (evaluation?.status === "alert") return "alert";
  if (position?.moving) return "driving";
  if (position?.atDepot) return "idle";
  if (position?.atStop) return "stopped";
  return evaluation?.status || "idle";
}

function StatusPill({ status }) {
  const meta = STATUS_META[status] || STATUS_META.idle;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700 ring-1 ring-inset ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

function timeAgo(iso) {
  if (!iso) return "";
  const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  return `${Math.round(minutes / 60)}h ago`;
}

/* ------------------------------------------------------- compact stat strip */

function StatTile({ label, value, suffix = "", icon: Icon, tone = "brand", hint }) {
  const tones = {
    brand: "bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-400",
    emerald: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400",
    amber: "bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400",
    rose: "bg-alert-50 text-alert-600 dark:bg-alert-950/60 dark:text-alert-400",
    slate: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
  };
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${tones[tone]}`}>
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          {label}
        </p>
        <p className="text-xl font-bold leading-tight tracking-tight text-slate-900 dark:text-slate-50">
          {typeof value === "number" ? <CountUp value={value} suffix={suffix} /> : value}
        </p>
        {hint && <p className="truncate text-[10px] text-slate-400 dark:text-slate-500">{hint}</p>}
      </div>
    </div>
  );
}

function StatStrip({ activeDrivers, moving, alerts, compliance }) {
  return (
    <Card className="grid grid-cols-2 divide-x divide-y divide-slate-100 overflow-hidden p-0 sm:grid-cols-4 sm:divide-y-0 dark:divide-slate-800">
      <StatTile
        label="Active drivers"
        value={activeDrivers}
        icon={TruckIcon}
        hint={`${moving} moving right now`}
      />
      <StatTile
        label="Moving"
        value={moving}
        icon={GaugeIcon}
        tone="emerald"
        hint="On the road"
      />
      <StatTile
        label="Open alerts"
        value={alerts}
        icon={AlertIcon}
        tone={alerts ? "rose" : "slate"}
        hint={alerts ? "Compliance attention" : "All clear"}
      />
      <StatTile
        label="Avg compliance"
        value={compliance ?? "—"}
        suffix={compliance != null ? "/100" : ""}
        icon={ShieldIcon}
        tone="amber"
        hint="Live fleet score"
      />
    </Card>
  );
}

function MapLegend() {
  const items = [
    { label: "Driving", color: "#0F6E5E" },
    { label: "Resting", color: "#E8A33D" },
    { label: "At stop", color: "#64748b" },
    { label: "Alert", color: "#D64545" },
  ];
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-[500] rounded-lg bg-white/92 px-2.5 py-2 text-[10px] font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 backdrop-blur dark:bg-surface-dark/92 dark:text-slate-200 dark:ring-slate-700">
      <p className="mb-1 text-[9px] uppercase tracking-wide text-slate-400">Driver status</p>
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: item.color }} />
            {item.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* --------------------------------------------------------- speed control */

function SpeedControl({ simulation, canEdit, onConfig, busy }) {
  const scale = simulation?.timeScale ?? 6;
  const running = simulation?.running ?? true;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
        <GaugeIcon className="h-3.5 w-3.5" /> Demo speed
      </span>
      {canEdit ? (
        <>
          <select
            className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-surface-dark dark:text-slate-200"
            value={scale}
            disabled={busy}
            onChange={(e) => onConfig({ timeScale: Number(e.target.value) })}
            aria-label="Simulated minutes per real second"
          >
            {[1, 3, 6, 12, 30, 60].map((v) => (
              <option key={v} value={v}>
                {v} sim-min / s
              </option>
            ))}
          </select>
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => onConfig({ running: !running })}
          >
            {running ? <PauseIcon className="h-3.5 w-3.5" /> : <PlayIcon className="h-3.5 w-3.5" />}
            {running ? "Pause" : "Resume"}
          </Button>
        </>
      ) : (
        <span className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {scale} sim-min / s · {running ? "running" : "paused"}
        </span>
      )}
    </div>
  );
}

/* ---------------------------------------------------------- driver panel */

function DriverPanel({
  position,
  evaluation,
  driver,
  plan,
  simulation,
  statusLog,
  progressHistory = [],
  onClose,
}) {
  const status = statusOf(position, evaluation);
  const laterDays = useMemo(() => {
    if (!plan?.days || !position || !simulation?.date) return [];
    return plan.days
      .filter((day) => day.date > simulation.date)
      .map((day) => {
        const assignment = day.assignments.find((a) => a.driverId === position.driverId);
        if (!assignment) return null;
        return { date: day.date, assignment };
      })
      .filter(Boolean);
  }, [plan, position, simulation?.date]);

  const stops = position?.stops || [];
  const progress = position?.progress ?? 0;
  const breakMinutes = evaluation?.minutesUntilBreak;
  const alert = evaluation?.alerts?.[0] || null;

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.22, ease: "easeOut" }}
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-surface-dark-raised"
    >
      <div className="flex items-start gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-100 text-xs font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
          {initials(position?.driverName || driver?.name || "")}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-50">
            {position?.driverName || driver?.name}
          </p>
          <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
            {driver?.vehicle?.label || "No vehicle"} · {driver?.providerName || "No provider"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-label="Close driver panel"
        >
          <XIcon className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusPill status={status} />
          <Badge tone="neutral">
            <ShieldIcon className="h-3 w-3" /> {driver?.complianceScore ?? "—"}/100
          </Badge>
          <Badge tone="neutral">{driver?.maxDailyHours ?? "—"}h / day</Badge>
          {position?.scripted?.speeding && (
            <Badge tone="danger">
              <GaugeIcon className="h-3 w-3" /> Scripted · {position.scripted.speeding.speedKmh} km/h
              in {position.scripted.speeding.limitKmh} zone
            </Badge>
          )}
          {position?.scripted?.offRoute && (
            <Badge tone="warning">
              <MapPinIcon className="h-3 w-3" /> Scripted off-route ·{" "}
              {position.scripted.offRoute.deviationKm} km
            </Badge>
          )}
        </div>

        {alert ? (
          <div className="rounded-lg border border-alert-200 bg-alert-50 px-3 py-2.5 text-[11px] text-alert-800 dark:border-alert-900 dark:bg-alert-950/40 dark:text-alert-300">
            <p className="flex items-center gap-1.5 font-bold">
              <AlertIcon className="h-3.5 w-3.5" /> {alert.title}
            </p>
            <p className="mt-1 leading-relaxed">{alert.message}</p>
          </div>
        ) : status === "driving" && breakMinutes !== undefined ? (
          <div className="rounded-lg bg-brand-50 px-3 py-2.5 text-[11px] text-brand-800 dark:bg-brand-950/40 dark:text-brand-300">
            <p className="flex items-center gap-1.5 font-semibold">
              <ClockIcon className="h-3.5 w-3.5" />
              {breakMinutes > 0
                ? `Next mandatory break in ${breakMinutes} min`
                : "Mandatory break is due now"}
            </p>
            <p className="mt-0.5 text-brand-700/80 dark:text-brand-400">
              {Math.round((evaluation?.continuousMinutes || 0) / 60)}h continuous driving of the 4h
              limit.
            </p>
          </div>
        ) : null}

        <div>
          <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span>Route progress</span>
            <span className="font-bold">
              {position?.completedStops ?? 0}/{position?.totalStops ?? 0} stops
            </span>
          </div>
          <ProgressBar value={progress} tone={status === "alert" ? "rose" : "brand"} />
          <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>Departed {position?.routeStart || "08:00"}</span>
            <span>Route ends {position?.routeEnd || "—"}</span>
          </div>
          <div className="mt-2 rounded-lg bg-slate-50 px-2 pt-1.5 pb-0.5 dark:bg-slate-800/50">
            <p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">
              Route completion since you opened this panel
            </p>
            {progressHistory.length > 1 && new Set(progressHistory).size > 1 ? (
              <Sparkline
                data={progressHistory.map((value, index) => ({ index, value }))}
                color={status === "alert" ? "#D64545" : "#0B6358"}
                height={38}
              />
            ) : (
              <p className="py-2 text-[10px] text-slate-400 dark:text-slate-500">
                The line draws itself as the demo clock advances.
              </p>
            )}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Today&apos;s stops
          </p>
          {stops.length === 0 ? (
            <p className="text-[11px] text-slate-400">No route assigned today.</p>
          ) : (
            <ol className="space-y-1.5">
              {stops.map((stop) => {
                const done = stop.sequence <= (position?.completedStops ?? 0);
                const isNext = stop.sequence === (position?.completedStops ?? 0) + 1;
                return (
                  <li
                    key={stop.orderId}
                    className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-[11px] ${
                      isNext
                        ? "border-accent-300 bg-accent-50/70 dark:border-accent-800 dark:bg-accent-900/20"
                        : "border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    <span
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${
                        done
                          ? "bg-brand-600 text-white"
                          : isNext
                            ? "bg-accent-500 text-white"
                            : "bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {done ? <CheckIcon className="h-3 w-3" /> : stop.sequence}
                    </span>
                    <span className="min-w-0 flex-1 truncate font-semibold text-slate-800 dark:text-slate-100">
                      {stop.wilaya}
                    </span>
                    <span className="font-mono text-slate-500 dark:text-slate-400">{stop.eta}</span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {laterDays.length > 0 && (
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Later in the period
            </p>
            <ul className="space-y-1.5">
              {laterDays.map(({ date, assignment }) => (
                <li
                  key={date}
                  className="flex items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-[11px] dark:bg-slate-800/50"
                >
                  <PackageIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="font-semibold text-slate-700 dark:text-slate-200">
                    {prettyDate(date)}
                  </span>
                  <span className="ml-auto text-slate-500 dark:text-slate-400">
                    {assignment.orders.length} stop{assignment.orders.length === 1 ? "" : "s"} ·{" "}
                    {hoursLabel(assignment.totalMinutes)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Status log
          </p>
          {!statusLog?.entries?.length ? (
            <p className="text-[11px] text-slate-400">No status entries yet.</p>
          ) : (
            <ul className="space-y-1">
              {[...statusLog.entries]
                .slice(-6)
                .reverse()
                .map((entry, index) => (
                  <li key={`${entry.timestamp}-${index}`} className="flex items-center gap-2 text-[11px]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        entry.status === "driving"
                          ? "bg-brand-500"
                          : entry.status === "resting"
                            ? "bg-accent-500"
                            : "bg-slate-400"
                      }`}
                    />
                    <span className="w-24 shrink-0 font-mono text-slate-500 dark:text-slate-400">
                      {clockTime(entry.timestamp)}
                    </span>
                    <span className="capitalize text-slate-700 dark:text-slate-200">
                      {entry.status}
                    </span>
                  </li>
                ))}
            </ul>
          )}
        </div>

        <p className="flex items-start gap-1.5 text-[10px] leading-relaxed text-slate-400">
          <InfoIcon className="mt-0.5 h-3 w-3 shrink-0" />
          Positions are simulated from the plan, not read from a GPS device.
        </p>
      </div>
    </motion.aside>
  );
}

/* ------------------------------------------------------------- alert feed */

function AlertFeed({ alerts, onResolve, busy }) {
  const critical = alerts.filter((alert) => alert.severity === "critical").length;

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={ShieldIcon}
        title={`Compliance alerts (${alerts.length})`}
        subtitle="Raised by the schedule check and the driving-status log."
        action={
          critical > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-alert-50 px-2.5 py-1 text-[10px] font-bold text-alert-700 dark:bg-alert-950/50 dark:text-alert-300">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-alert-400 opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-alert-500" />
              </span>
              {critical} critical
            </span>
          ) : null
        }
      />
      {alerts.length === 0 ? (
        <EmptyState
          icon={ShieldIcon}
          title="No open compliance alerts"
          description="The schedule and the status log have not raised anything. New violations appear here as the demo clock advances."
        />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {alerts.map((alert) => (
            <li key={alert.id} className="flex items-start gap-3 px-4 py-3">
              <span
                className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full ${
                  alert.severity === "critical"
                    ? "bg-alert-100 text-alert-700 dark:bg-alert-950/60 dark:text-alert-400"
                    : "bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300"
                }`}
              >
                <AlertIcon className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  {alert.title} · {alert.driverName}
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {alert.message}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">
                  <Badge tone={alert.severity === "critical" ? "danger" : "warning"}>
                    {alert.severity}
                  </Badge>
                  {alert.scripted && <Badge tone="neutral">scripted demo</Badge>}
                  <span>{alert.rule.replaceAll("_", " ")}</span>
                  <span>· {alert.date || prettyDate(String(alert.createdAt).slice(0, 10))}</span>
                  <span>· {timeAgo(alert.createdAt)}</span>
                </p>
              </div>
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => onResolve(alert.id)}
              >
                <CheckIcon className="h-3.5 w-3.5" /> Resolve
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------- issue feed */

function IssueRow({ issue, onAcknowledge, onReassign, busy }) {
  const [choice, setChoice] = useState(issue.suggestions?.[0]?.driverId || "");

  useEffect(() => {
    if (!choice && issue.suggestions?.length) setChoice(issue.suggestions[0].driverId);
  }, [choice, issue.suggestions]);

  const resolved = issue.status === "resolved";

  return (
    <li className="px-4 py-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300">
          <WrenchIcon className="h-3.5 w-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
            {ISSUE_LABELS[issue.type] || issue.type} · {issue.driverName}
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {issue.providerName} · affects {prettyDate(issue.affectedDate)}
          </p>
          {issue.note && (
            <p className="mt-1 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] italic text-slate-600 dark:bg-slate-800/50 dark:text-slate-300">
              “{issue.note}”
            </p>
          )}

          <div className="mt-1.5 flex flex-wrap gap-1">
            {issue.coversWholeDay ? (
              <Badge tone="warning">Whole day</Badge>
            ) : (
              (issue.affectedOrders || []).map((order) => (
                <Badge key={order.id} tone="neutral">
                  {order.reference} · {order.destination}
                </Badge>
              ))
            )}
            <Badge tone={resolved ? "success" : issue.status === "acknowledged" ? "brand" : "danger"}>
              {issue.status}
            </Badge>
          </div>

          {!resolved && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {issue.status === "reported" && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => onAcknowledge(issue.id)}
                >
                  <CheckIcon className="h-3.5 w-3.5" /> Acknowledge
                </Button>
              )}

              {issue.suggestions?.length ? (
                <>
                  <select
                    className="h-8 max-w-[15rem] rounded-lg border border-slate-300 bg-white px-2 text-xs text-slate-700 dark:border-slate-700 dark:bg-surface-dark dark:text-slate-200"
                    value={choice}
                    onChange={(e) => setChoice(e.target.value)}
                    aria-label="Replacement driver"
                  >
                    {issue.suggestions.map((s) => (
                      <option key={s.driverId} value={s.driverId}>
                        {s.sameProvider ? "★ " : ""}
                        {s.driverName} · {s.providerName} · {Math.round(s.remainingHours)}h left
                      </option>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    disabled={busy || !choice}
                    onClick={() => onReassign(issue.id, choice)}
                  >
                    <RefreshIcon className="h-3.5 w-3.5" /> Reassign &amp; recalculate
                  </Button>
                </>
              ) : (
                <span className="text-[11px] text-alert-600 dark:text-alert-400">
                  No available replacement with capacity for that day.
                </span>
              )}
            </div>
          )}

          {resolved && issue.replacementDriverId && (
            <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400">
              Reassigned and the plan was recalculated.
            </p>
          )}
        </div>
      </div>
    </li>
  );
}

export function IssueFeed({ issues, onAcknowledge, onReassign, busy }) {
  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={WrenchIcon}
        title={`Driver issues (${issues.length})`}
        subtitle="Reported from the driver screen. Same-provider replacements are suggested first."
      />
      {issues.length === 0 ? (
        <EmptyState
          icon={WrenchIcon}
          title="No open driver issues"
          description="When a driver reports a breakdown or an absence from their phone, it appears here with suggested replacements."
        />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
          {issues.map((issue) => (
            <IssueRow
              key={issue.id}
              issue={issue}
              onAcknowledge={onAcknowledge}
              onReassign={onReassign}
              busy={busy}
            />
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------- page */

export default function LiveOps() {
  const { role } = useAuth();
  const toast = useToast();
  const {
    positions, drivers: evaluations, routes, alerts, issues, simulation,
    connected, mode, refresh,
  } = useLive();

  const [selectedDriverId, setSelectedDriverId] = useState(null);
  const [driverRecords, setDriverRecords] = useState([]);
  const [planData, setPlanData] = useState(null);
  const [statusLog, setStatusLog] = useState(null);
  const [busy, setBusy] = useState(false);
  // Route completion over the last snapshots, per driver, for the panel
  // sparkline. Kept client-side; nothing extra is requested from the API.
  const [progressHistory, setProgressHistory] = useState({});

  const loadStatic = useCallback(async () => {
    try {
      const [drivers, providers, current] = await Promise.all([
        api.drivers(),
        api.providers(),
        api.currentPlan(),
      ]);
      const providerById = new Map(providers.map((p) => [p.id, p]));
      setDriverRecords(
        drivers.map((driver) => ({
          ...driver,
          providerName: providerById.get(driver.providerId)?.name || "No provider",
        }))
      );
      setPlanData(current);
    } catch (err) {
      toast.error(err.message);
    }
  }, [toast]);

  useEffect(() => {
    loadStatic();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedDriverId) {
      setStatusLog(null);
      return undefined;
    }
    let cancelled = false;
    api
      .driverStatusLogById(selectedDriverId)
      .then((data) => {
        if (!cancelled) setStatusLog(data);
      })
      .catch(() => {
        if (!cancelled) setStatusLog(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDriverId, simulation?.minutes ? Math.floor(simulation.minutes / 30) : 0]);

  useEffect(() => {
    if (!positions.length) return;
    setProgressHistory((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const position of positions) {
        const value = Math.round((position.progress ?? 0) * 100);
        const series = next[position.driverId] ? [...next[position.driverId]] : [];
        if (series[series.length - 1] !== value) {
          series.push(value);
          if (series.length > 40) series.shift();
          next[position.driverId] = series;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [positions]);

  const driverById = useMemo(
    () => new Map(driverRecords.map((d) => [d.id, d])),
    [driverRecords]
  );
  const evaluationById = useMemo(
    () => new Map(evaluations.map((e) => [e.driverId, e])),
    [evaluations]
  );
  const positionById = useMemo(
    () => new Map(positions.map((p) => [p.driverId, p])),
    [positions]
  );

  // Average compliance of the drivers currently on the road, from the fleet
  // records (the live evaluation does not carry the score itself).
  const fleetCompliance = useMemo(() => {
    const scores = positions
      .map((position) => driverById.get(position.driverId)?.complianceScore)
      .filter((value) => typeof value === "number");
    if (!scores.length) return null;
    return Math.round(scores.reduce((sum, value) => sum + value, 0) / scores.length);
  }, [positions, driverById]);

  const selectedPosition = selectedDriverId ? positionById.get(selectedDriverId) : null;
  const selectedEvaluation = selectedDriverId ? evaluationById.get(selectedDriverId) : null;
  const selectedDriver = selectedDriverId ? driverById.get(selectedDriverId) : null;

  const setConfig = async (patch) => {
    setBusy(true);
    try {
      await api.setLiveConfig(patch);
      await refresh();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const resolveAlert = async (id) => {
    setBusy(true);
    try {
      await api.resolveAlert(id);
      await refresh();
      toast.success("Alert resolved");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const acknowledgeIssue = async (id) => {
    setBusy(true);
    try {
      await api.acknowledgeIssue(id);
      await refresh();
      toast.success("Issue acknowledged");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reassignIssue = async (id, newDriverId) => {
    setBusy(true);
    try {
      const result = await api.reassignIssue(id, newDriverId);
      await Promise.all([refresh(), loadStatic()]);
      if (result.warnings?.length) {
        toast.error(`Reassigned, but: ${result.warnings.join("; ")}`);
      } else {
        toast.success("Orders reassigned and plan recalculated");
      }
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const moving = positions.filter((p) => p.moving).length;
  const alertCount = alerts.length;

  return (
    <div className="space-y-4">
      {/* header */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <div className="flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-brand-600 text-white">
              <MapPinIcon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                Live operations
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {simulation
                  ? `Simulated clock ${simulation.clock} · ${simulation.date}`
                  : "Waiting for the first snapshot…"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={connected ? "success" : "warning"}>
              <span className={`h-1.5 w-1.5 rounded-full ${connected ? "bg-emerald-500" : "bg-accent-500"}`} />
              {connected ? (mode === "sse" ? "SSE live" : "Polling fallback") : "Reconnecting"}
            </Badge>
            <Badge tone="neutral">
              <WrenchIcon className="h-3 w-3" /> {issues.length} issue{issues.length === 1 ? "" : "s"}
            </Badge>
          </div>

          <div className="ml-auto">
            <SpeedControl
              simulation={simulation}
              canEdit={role === "admin"}
              onConfig={setConfig}
              busy={busy}
            />
          </div>
        </div>

        <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-accent-200 bg-accent-50 px-3 py-2 text-[11px] text-accent-800 dark:border-accent-800 dark:bg-accent-900/20 dark:text-accent-300">
          <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>
            <span className="font-bold">Simulated positions — demo mode.</span> No GPS or
            telematics device is connected. Each truck is the published plan played forward on a
            demo clock; routes use the free OSRM demo server, with a dashed straight-line fallback.
          </p>
        </div>
      </Card>

      <StatStrip
        activeDrivers={positions.length}
        moving={moving}
        alerts={alertCount}
        compliance={fleetCompliance}
      />

      {/* map + panel */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <Card className="relative overflow-hidden p-0">
          <div className="h-[420px] w-full sm:h-[520px] xl:h-[600px]">
            <LiveMap
              positions={positions}
              routes={routes}
              evaluations={evaluations}
              selectedDriverId={selectedDriverId}
              onSelect={(id) => setSelectedDriverId((current) => (current === id ? null : id))}
            />
          </div>
          <div className="pointer-events-none absolute left-3 top-3 z-[500] rounded-lg bg-white/90 px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 backdrop-blur dark:bg-surface-dark/90 dark:text-slate-200 dark:ring-slate-700">
            <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            Simulated positions — demo mode
          </div>
          <MapLegend />
        </Card>

        <div className="min-h-[420px] xl:min-h-[600px]">
          <AnimatePresence mode="wait">
            {selectedDriverId && selectedPosition ? (
              <DriverPanel
                key={selectedDriverId}
                position={selectedPosition}
                evaluation={selectedEvaluation}
                driver={selectedDriver}
                plan={planData?.plan}
                simulation={simulation}
                statusLog={statusLog}
                progressHistory={progressHistory[selectedDriverId] || []}
                onClose={() => setSelectedDriverId(null)}
              />
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-surface-dark-raised"
              >
                <CardHeader
                  icon={TruckIcon}
                  title="Driver detail"
                  subtitle="Click a truck on the map to open its route, progress and compliance."
                />
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                    {positions.map((position) => {
                      const evaluation = evaluationById.get(position.driverId);
                      const status = statusOf(position, evaluation);
                      return (
                        <li key={position.driverId}>
                          <button
                            type="button"
                            onClick={() => setSelectedDriverId(position.driverId)}
                            className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                          >
                            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {initials(position.driverName)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
                                {position.driverName}
                              </span>
                              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                                {position.completedStops}/{position.totalStops} stops ·{" "}
                                {position.nextStop
                                  ? `next ${position.nextStop.wilaya}`
                                  : position.atDepot
                                    ? "at depot"
                                    : "at customer"}
                              </span>
                            </span>
                            <StatusPill status={status} />
                          </button>
                        </li>
                      );
                    })}
                    {positions.length === 0 && (
                      <li>
                        <EmptyState
                          icon={MapPinIcon}
                          title="No drivers on the road"
                          description="Generate a plan for today and start the demo clock."
                        />
                      </li>
                    )}
                  </ul>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* feeds */}
      <div className="grid gap-4 xl:grid-cols-2">
        <AlertFeed alerts={alerts} onResolve={resolveAlert} busy={busy} />
        <IssueFeed
          issues={issues}
          onAcknowledge={acknowledgeIssue}
          onReassign={reassignIssue}
          busy={busy}
        />
      </div>

      <div className="flex items-center justify-between px-1 pb-2 text-[11px] text-slate-400">
        <span>
          {simulation
            ? `Demo clock wraps at 22:00 · loop ${simulation.loops ?? 0}`
            : "Connecting to the live hub…"}
        </span>
        <Button size="sm" variant="ghost" onClick={refresh}>
          <RefreshIcon className="h-3.5 w-3.5" /> Refresh snapshot
        </Button>
      </div>
    </div>
  );
}
