/**
 * The planning board — the screen the whole pitch hinges on.
 *
 * It renders the output of `generatePlan` day by day, driver by driver, and
 * makes three things visible that a CRUD app would hide:
 *
 *   1. WHY each order went where it went (hover any stop),
 *   2. WHAT could not be planned and why (the unassigned panel),
 *   3. HOW MUCH better this is than a FIFO spreadsheet (the comparison panel).
 *
 * It also owns the period picker, because "the plan must be regenerable" is a
 * product requirement, not a footnote: changing the period and pressing
 * Recalculate is a first-class action here.
 */
import { useEffect, useMemo, useState } from "react";
import {
  AlertIcon,
  ArrowLeftIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  InfoIcon,
  PlayIcon,
  RefreshIcon,
  RouteIcon,
  SparkIcon,
  TruckIcon,
} from "./icons.jsx";
import { PRIORITY_COLORS } from "./charts.jsx";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  PriorityBadge,
  ProgressBar,
  Tooltip,
} from "./ui.jsx";
import {
  addDaysISO,
  clockTime,
  hoursLabel,
  initials,
  kg,
  pct,
  prettyDate,
  todayISO,
} from "../lib/format.js";

/* --------------------------------------------------------------- period bar */

function periodError(start, end) {
  if (!start || !end) return "Pick both dates";
  if (end < start) return "The end date is before the start date";
  const days = Math.round((new Date(end) - new Date(start)) / 86400000) + 1;
  if (days > 7) return "A planning period cannot exceed 7 days";
  return null;
}

function PeriodControls({ period, onChange, onGenerate, loading, canGenerate }) {
  const [start, setStart] = useState(period?.start || todayISO());
  const [end, setEnd] = useState(period?.end || addDaysISO(todayISO(), 2));
  const [error, setError] = useState(null);

  // Follow the server when a plan is generated elsewhere (e.g. dashboard).
  useEffect(() => {
    if (period?.start) setStart(period.start);
    if (period?.end) setEnd(period.end);
  }, [period?.start, period?.end]);

  const setHorizon = (days) => {
    const s = todayISO();
    setStart(s);
    setEnd(addDaysISO(s, days - 1));
    setError(null);
  };

  const submit = () => {
    const err = periodError(start, end);
    setError(err);
    if (err) return;
    onChange?.({ start, end });
    onGenerate(start, end);
  };

  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Period start" className="w-40">
          <input
            type="date"
            className="input"
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              setError(null);
            }}
          />
        </Field>
        <Field label="Period end" className="w-40">
          <input
            type="date"
            className="input"
            value={end}
            onChange={(e) => {
              setEnd(e.target.value);
              setError(null);
            }}
          />
        </Field>

        <div className="flex items-center gap-1.5 pb-0.5">
          {[1, 3, 7].map((d) => (
            <Button key={d} type="button" variant="secondary" size="sm" onClick={() => setHorizon(d)}>
              {d} day{d > 1 ? "s" : ""}
            </Button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2 pb-0.5">
          <span className="hidden text-[11px] text-slate-500 sm:inline dark:text-slate-400">
            Maximum horizon: 7 days
          </span>
          <Button onClick={submit} disabled={loading || !canGenerate}>
            {loading ? (
              <>
                <RefreshIcon className="h-4 w-4 animate-spin" /> Planning…
              </>
            ) : (
              <>
                <PlayIcon className="h-4 w-4" /> Recalculate plan
              </>
            )}
          </Button>
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertIcon className="h-3.5 w-3.5" /> {error}
        </p>
      )}
    </Card>
  );
}

/* ---------------------------------------------------------------- stop row */

function StopRow({ index, order, eta, reasons, atRisk = false }) {
  if (!order) return null;
  return (
    <div className="flex items-start gap-2.5 border-t border-slate-100 px-3 py-2 first:border-t-0 dark:border-slate-800/70">
      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
        {index + 1}
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[11px] font-semibold text-slate-400">{eta || "--:--"}</span>
          <span className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
            {order.destination}
          </span>
          <PriorityBadge priority={order.priority} />
          {atRisk && (
            <Badge tone="warning">
              <AlertIcon className="h-2.5 w-2.5" /> At risk
            </Badge>
          )}
          {order.status === "delivered" && (
            <Badge tone="success">
              <CheckIcon className="h-2.5 w-2.5" /> Delivered
            </Badge>
          )}
        </div>
        <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
          {order.reference} · {kg(order.size)}
        </p>
      </div>

      <Tooltip
        content={
          <div className="space-y-1">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
              Why this assignment
            </p>
            <ul className="space-y-1">
              {(reasons || []).map((r, i) => (
                <li key={i} className="flex gap-1.5">
                  <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-brand-400" />
                  {r}
                </li>
              ))}
            </ul>
          </div>
        }
      >
        <button
          type="button"
          className="mt-0.5 rounded p-0.5 text-slate-300 transition hover:text-brand-500 dark:text-slate-600 dark:hover:text-brand-400"
          aria-label={`Why is ${order.reference} on this route?`}
        >
          <InfoIcon className="h-3.5 w-3.5" />
        </button>
      </Tooltip>
    </div>
  );
}

/* -------------------------------------------------------------- driver card */

function DriverRoute({ assignment, ordersById, atRiskOrderIds }) {
  const loadPct = assignment.utilization || 0;
  const hoursPct = assignment.hoursUtilization || 0;

  // Prefer the resequenced stops (nearest-neighbour + 2-opt) so the board
  // shows the route the driver will actually drive, with its own ETAs. Older
  // plans without `stops` fall back to the assignment order.
  const stops = assignment.stops?.length
    ? assignment.stops
    : assignment.orders.map((orderId, i) => ({
        orderId,
        sequence: i + 1,
        eta: assignment.etas?.[orderId],
      }));

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2.5 bg-slate-50/80 px-3 py-2 dark:bg-slate-800/50">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-100 text-[10px] font-bold text-brand-700 dark:bg-brand-950 dark:text-brand-300">
          {initials(assignment.driverName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-100">
            {assignment.driverName}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            {assignment.orders.length} stop{assignment.orders.length > 1 ? "s" : ""} ·{" "}
            {hoursLabel(assignment.totalMinutes)}
          </p>
        </div>
        <Badge tone={loadPct > 0.9 ? "warning" : "neutral"}>{pct(loadPct)}</Badge>
      </div>

      <div>
        {stops.map((stop, i) => (
          <StopRow
            key={stop.orderId}
            index={(stop.sequence ?? i + 1) - 1}
            order={ordersById.get(stop.orderId)}
            eta={stop.eta}
            reasons={assignment.reasons?.[stop.orderId]}
            atRisk={atRiskOrderIds?.has(stop.orderId)}
          />
        ))}
      </div>

      <div className="space-y-1.5 border-t border-slate-100 bg-slate-50/60 px-3 py-2 dark:border-slate-800/70 dark:bg-slate-800/30">
        <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
          <span>
            Load {kg(assignment.totalSize)} / {kg(assignment.capacity)}
          </span>
          <span>
            Hours {hoursLabel(assignment.totalMinutes)} / {assignment.maxDailyHours}h
          </span>
        </div>
        <div className="flex gap-1.5">
          <ProgressBar value={loadPct} tone={loadPct > 0.9 ? "amber" : "brand"} />
          <ProgressBar value={hoursPct} tone={hoursPct > 0.9 ? "rose" : "emerald"} />
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- day */

function DayColumn({ day, ordersById, atRiskOrderIds }) {
  const stopCount = day.assignments.reduce((sum, a) => sum + a.orders.length, 0);
  const totalSize = day.assignments.reduce((sum, a) => sum + a.totalSize, 0);

  return (
    <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-900/40">
      <header className="mb-3 flex items-center justify-between gap-2 px-1">
        <div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {prettyDate(day.date)}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {stopCount} stop{stopCount === 1 ? "" : "s"} · {kg(totalSize)} ·{" "}
            {day.assignments.length} driver{day.assignments.length === 1 ? "" : "s"}
          </p>
        </div>
        <Badge tone={stopCount ? "brand" : "neutral"}>{day.date.slice(5)}</Badge>
      </header>

      {day.assignments.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-[11px] text-slate-400 dark:border-slate-700">
          Nothing scheduled
        </div>
      ) : (
        <div className="space-y-2.5">
          {day.assignments.map((assignment) => (
            <DriverRoute
              key={`${day.date}-${assignment.driverId}`}
              assignment={assignment}
              ordersById={ordersById}
              atRiskOrderIds={atRiskOrderIds}
            />
          ))}
        </div>
      )}
    </section>
  );
}

/* ------------------------------------------------------------- comparison */

function Comparison({ plan }) {
  const c = plan?.comparison;
  if (!c) return null;

  const rows = [
    ["Orders assigned", c.optimized.assigned, c.naive.assigned],
    ["Deadlines missed", c.optimized.deadlinesMissed, c.naive.deadlinesMissed],
    ["High-priority missed", c.optimized.highPriorityMissed, c.naive.highPriorityMissed],
    ["Fleet utilisation", pct(c.optimized.utilization), pct(c.naive.utilization)],
    ["Load imbalance", pct(c.optimized.utilizationGap), pct(c.naive.utilizationGap)],
  ];

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={SparkIcon}
        title="Orkestr vs. a FIFO spreadsheet"
        subtitle="Same orders, same drivers, same legal limits — only the ordering strategy differs."
      />
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="table-head">
            <tr>
              <th className="px-4 py-2 font-semibold">Metric</th>
              <th className="px-4 py-2 font-semibold">Orkestr</th>
              <th className="px-4 py-2 font-semibold">FIFO</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {rows.map(([label, opt, fifo]) => {
              const better =
                label.includes("missed") || label === "Load imbalance"
                  ? opt < fifo
                  : label === "Orders assigned" || label === "Fleet utilisation"
                    ? opt > fifo
                    : false;
              return (
                <tr key={label} className="row-hover">
                  <td className="px-4 py-2 text-xs text-slate-600 dark:text-slate-300">{label}</td>
                  <td className="px-4 py-2 text-xs font-semibold text-slate-900 dark:text-slate-50">
                    {opt}
                    {better && <CheckIcon className="ml-1 inline h-3 w-3 text-emerald-500" />}
                  </td>
                  <td className="px-4 py-2 text-xs text-slate-500 dark:text-slate-400">{fifo}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-4 border-t border-slate-200 bg-brand-50/60 px-4 py-3 text-xs dark:border-slate-800 dark:bg-brand-950/30">
        <span className="font-semibold text-brand-800 dark:text-brand-300">
          {c.deadlinesAvoided} deadline{c.deadlinesAvoided === 1 ? "" : "s"} saved
        </span>
        <span className="font-semibold text-brand-800 dark:text-brand-300">
          {c.highPriorityAvoided} high-priority order
          {c.highPriorityAvoided === 1 ? "" : "s"} saved
        </span>
      </div>
    </Card>
  );
}

/* --------------------------------------------------------------- calendar */

function daySummary(day, ordersById) {
  const orders = (day.assignments || []).flatMap((assignment) =>
    (assignment.orders || []).map((id) => ordersById.get(id)).filter(Boolean)
  );
  const high = orders.filter((order) => order.priority === "High").length;
  const totalSize = day.assignments.reduce((sum, a) => sum + (a.totalSize || 0), 0);
  return { orders, high, totalSize };
}

function CalendarView({ plan, ordersById, onOpenDay }) {
  const days = plan.days || [];
  const summaries = days.map((day) => ({ day, ...daySummary(day, ordersById) }));
  const maxCount = Math.max(1, ...summaries.map((entry) => entry.orders.length));
  const unassigned = plan.unassigned?.length || 0;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          A second lens on the same plan. Darker cells carry more orders; a red edge means
          high-priority work that day. Click a day for the driver-by-driver detail.
        </p>
        <div className="flex items-center gap-3 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
          {Object.entries(PRIORITY_COLORS).map(([priority, color]) => (
            <span key={priority} className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ background: color }} />
              {priority}
            </span>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {summaries.map(({ day, orders, high, totalSize }) => {
          const intensity = orders.length / maxCount;
          const driverCount = day.assignments.length;
          return (
            <button
              type="button"
              key={day.date}
              onClick={() => onOpenDay(day.date)}
              className="group relative flex min-h-[152px] flex-col rounded-xl border border-slate-200 p-3 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none dark:border-slate-800"
              style={{
                background: `linear-gradient(160deg, rgba(11,99,88,${
                  0.05 + intensity * 0.24
                }), rgba(11,99,88,0.02) 70%)`,
                boxShadow: high ? "inset 0 0 0 1.5px rgba(214,69,69,0.35)" : undefined,
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                    {prettyDate(day.date)}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400">
                    {driverCount} driver{driverCount === 1 ? "" : "s"} · {kg(totalSize)}
                  </p>
                </div>
                <span className="rounded-md bg-white/80 px-1.5 py-0.5 text-[10px] font-bold text-brand-700 ring-1 ring-brand-200 dark:bg-slate-900/70 dark:text-brand-300 dark:ring-brand-800">
                  {orders.length}
                </span>
              </div>

              <div className="mt-2 flex flex-wrap gap-1">
                {orders.slice(0, 12).map((order) => (
                  <span
                    key={order.id}
                    title={`${order.reference} · ${order.destination} · ${order.priority}`}
                    className="h-2.5 w-2.5 rounded-full ring-1 ring-white/70 dark:ring-slate-900/70"
                    style={{ background: PRIORITY_COLORS[order.priority] || "#64748b" }}
                  />
                ))}
                {orders.length > 12 && (
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    +{orders.length - 12}
                  </span>
                )}
                {orders.length === 0 && (
                  <span className="text-[10px] text-slate-400">Nothing scheduled</span>
                )}
              </div>

              <div className="mt-auto flex items-center justify-between gap-1 pt-2">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  {high ? `${high} high priority` : "No high priority"}
                </span>
                <span className="text-[10px] font-bold text-brand-700 opacity-0 transition group-hover:opacity-100 dark:text-brand-300">
                  Open →
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {unassigned > 0 && (
        <p className="flex items-center gap-1.5 px-1 text-[11px] text-slate-500 dark:text-slate-400">
          <AlertIcon className="h-3.5 w-3.5 text-rose-500" />
          {unassigned} order{unassigned === 1 ? "" : "s"} could not be assigned and therefore do
          not appear on the calendar. See the unassigned panel below.
        </p>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ board */

export default function PlanBoard({
  plan,
  orders = [],
  atRiskOrderIds,
  stale = false,
  loading = false,
  onGenerate,
  onPeriodChange,
  canGenerate = true,
  timeModel,
}) {
  const ordersById = useMemo(() => new Map(orders.map((o) => [o.id, o])), [orders]);

  // Board / calendar are two lenses on the same `plan.days`; the calendar can
  // drill into a single day and reuse the very same DayColumn.
  const [view, setView] = useState("board");
  const [drillDay, setDrillDay] = useState(null);
  const drill = useMemo(
    () => (drillDay ? plan?.days?.find((day) => day.date === drillDay) || null : null),
    [drillDay, plan]
  );

  // A regenerated plan no longer contains the drilled-into day: fall back to
  // the calendar instead of showing an empty detail panel.
  useEffect(() => {
    if (!drillDay) return;
    if (!plan?.days?.some((day) => day.date === drillDay)) setDrillDay(null);
  }, [drillDay, plan]);

  const period = plan ? { start: plan.periodStart, end: plan.periodEnd } : null;
  const totalStops = plan?.days?.reduce(
    (sum, d) => sum + d.assignments.reduce((s, a) => s + a.orders.length, 0),
    0
  );

  return (
    <div className="space-y-4">
      <PeriodControls
        period={period}
        onChange={onPeriodChange}
        onGenerate={onGenerate}
        loading={loading}
        canGenerate={canGenerate}
      />

      {stale && plan && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Inputs changed since this plan was generated.</p>
            <p className="mt-0.5 text-amber-700 dark:text-amber-400">
              An order, driver, vehicle or planning weight was edited. Press{" "}
              <span className="font-semibold">Recalculate plan</span> to see the updated assignment.
            </p>
          </div>
        </div>
      )}

      {!plan ? (
        <Card>
          <EmptyState
            icon={RouteIcon}
            title="No plan generated yet"
            description="Pick a period between 1 and 7 days and press Recalculate plan. Orkestr will assign every order to a driver, day by day, respecting capacity, legal hours and availability."
            action={
              canGenerate && (
                <Button
                  onClick={() =>
                    onGenerate(period?.start || todayISO(), period?.end || addDaysISO(todayISO(), 2))
                  }
                  disabled={loading}
                >
                  <PlayIcon className="h-4 w-4" /> Generate the plan
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <>
          {/* metrics */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              {
                label: "Assigned",
                value: `${plan.metrics.assigned}/${plan.metrics.total}`,
                sub: `${totalStops} scheduled stops`,
                tone: "text-emerald-600 dark:text-emerald-400",
                icon: CheckIcon,
              },
              {
                label: "Unassigned",
                value: plan.unassigned.length,
                sub: plan.unassigned.length ? "needs attention" : "nothing left behind",
                tone: plan.unassigned.length
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-slate-900 dark:text-slate-50",
                icon: AlertIcon,
              },
              {
                label: "Fleet utilisation",
                value: pct(plan.metrics.utilization),
                sub: `${plan.metrics.driversUsed} driver${plan.metrics.driversUsed === 1 ? "" : "s"} used`,
                tone: "text-slate-900 dark:text-slate-50",
                icon: TruckIcon,
              },
              {
                label: "Deadlines missed",
                value: plan.comparison?.optimized?.deadlinesMissed ?? 0,
                sub: `FIFO would miss ${plan.comparison?.naive?.deadlinesMissed ?? 0}`,
                tone: "text-slate-900 dark:text-slate-50",
                icon: ClockIcon,
              },
            ].map((m) => (
              <Card key={m.label} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {m.label}
                  </p>
                  <m.icon className="h-4 w-4 text-slate-300 dark:text-slate-600" />
                </div>
                <p className={`mt-1 text-2xl font-bold tracking-tight ${m.tone}`}>{m.value}</p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{m.sub}</p>
              </Card>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[11px] text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1">
              <CalendarIcon className="h-3.5 w-3.5" />
              {prettyDate(plan.periodStart)} → {prettyDate(plan.periodEnd)}
            </span>
            <span className="flex items-center gap-1">
              <RefreshIcon className="h-3.5 w-3.5" />
              Generated at {clockTime(plan.generatedAt)}
            </span>
            {plan.outOfScope > 0 && (
              <span>{plan.outOfScope} order(s) due later are outside this period</span>
            )}
            {timeModel && (
              <Tooltip
                content={
                  <div className="space-y-1">
                    <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">
                      Time model
                    </p>
                    <p>
                      No GPS or routing data in this version. Each stop is estimated as{" "}
                      {timeModel.serviceMinutes} min handling +{" "}
                      {timeModel.minutesPer1000Units} min per 1,000 units, plus{" "}
                      {timeModel.travelMinutesPerWilayaChange} min whenever the destination wilaya
                      changes. Routes start at 08:00.
                    </p>
                  </div>
                }
              >
                <button
                  type="button"
                  className="flex items-center gap-1 underline decoration-dotted underline-offset-2 hover:text-brand-600 dark:hover:text-brand-400"
                >
                  <InfoIcon className="h-3.5 w-3.5" /> How is time estimated?
                </button>
              </Tooltip>
            )}

            <div className="ml-auto inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-800 dark:bg-slate-900">
              <button
                type="button"
                onClick={() => {
                  setView("board");
                  setDrillDay(null);
                }}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  view === "board"
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
                aria-pressed={view === "board"}
              >
                <RouteIcon className="h-3.5 w-3.5" /> Board
              </button>
              <button
                type="button"
                onClick={() => setView("calendar")}
                className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  view === "calendar"
                    ? "bg-brand-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                }`}
                aria-pressed={view === "calendar"}
              >
                <CalendarIcon className="h-3.5 w-3.5" /> Calendar
              </button>
            </div>
          </div>

          {view === "board" ? (
            <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
              {plan.days.map((day) => (
                <DayColumn
                  key={day.date}
                  day={day}
                  ordersById={ordersById}
                  atRiskOrderIds={atRiskOrderIds}
                />
              ))}
            </div>
          ) : drillDay && drill ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <Button variant="secondary" size="sm" onClick={() => setDrillDay(null)}>
                  <ArrowLeftIcon className="h-3.5 w-3.5" /> All days
                </Button>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  {prettyDate(drill.date)}
                </p>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Driver-by-driver assignments for this day.
                </span>
              </div>
              <div className="max-w-3xl">
                <DayColumn
                  day={drill}
                  ordersById={ordersById}
                  atRiskOrderIds={atRiskOrderIds}
                />
              </div>
            </div>
          ) : (
            <CalendarView
              plan={plan}
              ordersById={ordersById}
              onOpenDay={(date) => setDrillDay(date)}
            />
          )}

          {/* unassigned */}
          <Card className="overflow-hidden">
            <CardHeader
              icon={AlertIcon}
              title={`Unassigned orders (${plan.unassigned.length})`}
              subtitle="Left out on purpose rather than forcing an illegal assignment."
            />
            {plan.unassigned.length === 0 ? (
              <p className="px-5 py-4 text-xs text-slate-500 dark:text-slate-400">
                Every order in this period fits within the fleet's capacity, legal hours and
                availability.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {plan.unassigned.map((u) => {
                  const order = ordersById.get(u.orderId);
                  return (
                    <li key={u.orderId} className="flex items-start gap-3 px-5 py-3">
                      <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                          {order ? `${order.reference} · ${order.destination}` : u.orderId}
                          {order && (
                            <span className="ml-2 font-normal text-slate-500 dark:text-slate-400">
                              {kg(order.size)} · {order.priority}
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {u.reason}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Comparison plan={plan} />
        </>
      )}
    </div>
  );
}
