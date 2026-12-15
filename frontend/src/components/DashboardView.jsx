/**
 * Dashboard shared by admin and dispatcher.
 *
 * The two roles read the same data but the dispatcher does not get the
 * fleet-wide "orders per driver" comparison — that is an admin staffing view.
 * Everything else is one implementation, so the two dashboards cannot drift
 * apart visually or numerically.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../lib/api.js";
import { useLive } from "../context/LiveContext.jsx";
import { PRIORITIES } from "../lib/constants.js";
import {
  addDaysISO,
  clockTime,
  pct,
  prettyDate,
  todayISO,
} from "../lib/format.js";
import {
  AlertIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  PackageIcon,
  PlayIcon,
  RefreshIcon,
  RouteIcon,
  ShieldIcon,
  SlidersIcon,
  SparkIcon,
  TruckIcon,
  UsersIcon,
} from "./icons.jsx";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Kpi,
  Modal,
  ProgressBar,
  Skeleton,
  SkeletonGrid,
  useToast,
} from "./ui.jsx";
import {
  ChartCard,
  ChartEmpty,
  DriverLoadBar,
  PeriodLineChart,
  PRIORITY_COLORS,
  PriorityDonut,
  STATUS_COLORS,
  STATUS_LABELS,
  StatusBarChart,
  countBy,
  shortDay,
} from "./charts.jsx";

/* ------------------------------------------------------------- date helpers */

function eachDay(start, end) {
  if (!start || !end) return [];
  const days = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 31) {
    days.push(cursor);
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }
  return days;
}

const LIVE_DOT = {
  driving: "bg-brand-500",
  resting: "bg-accent-500",
  stopped: "bg-slate-400",
  idle: "bg-slate-300",
  alert: "bg-alert-500",
};

const LIVE_LABEL = {
  driving: "Driving",
  resting: "Resting",
  stopped: "At a stop",
  idle: "Idle",
  alert: "Alert",
};

function liveStatus(position, evaluation) {
  if (evaluation?.status === "alert") return "alert";
  if (position?.moving) return "driving";
  if (position?.atDepot) return "idle";
  if (position?.atStop) return "stopped";
  return "idle";
}

/* ------------------------------------------------------- live status strip */

function LiveStrip({ positions, evaluations, to }) {
  const evaluationById = useMemo(
    () => new Map((evaluations || []).map((entry) => [entry.driverId, entry])),
    [evaluations]
  );

  if (!positions?.length) {
    return (
      <div className="px-5 py-6 text-center text-[11px] text-slate-400 dark:text-slate-500">
        No live snapshot yet. Start the demo clock on the Live operations page.
      </div>
    );
  }

  return (
    <div className="flex gap-2 overflow-x-auto px-4 py-3">
      {positions.map((position) => {
        const status = liveStatus(position, evaluationById.get(position.driverId));
        const live = status === "driving" || status === "alert";
        const progress = position.totalStops
          ? Math.round((position.completedStops / position.totalStops) * 100)
          : 0;
        return (
          <Link
            key={position.driverId}
            to={to}
            className="group flex min-w-[172px] shrink-0 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 transition hover:border-brand-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900 dark:hover:border-brand-800"
          >
            <span className="relative grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {position.driverName
                .trim()
                .split(/\s+/)
                .map((part) => part[0])
                .slice(0, 2)
                .join("")}
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${LIVE_DOT[status]}`}
              >
                {live && (
                  <span
                    className={`absolute inset-0 animate-ping rounded-full motion-reduce:animate-none ${LIVE_DOT[status]} opacity-70`}
                  />
                )}
              </span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] font-semibold text-slate-800 dark:text-slate-100">
                {position.driverName}
              </span>
              <span className="block text-[10px] text-slate-500 dark:text-slate-400">
                {LIVE_LABEL[status]} · {progress}% route
              </span>
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/* --------------------------------------------------------------- dashboard */

export default function DashboardView({ role }) {
  const toast = useToast();
  const { positions, drivers: liveEvaluations } = useLive();
  const [stats, setStats] = useState(null);
  const [orders, setOrders] = useState([]);
  const [driverRecords, setDriverRecords] = useState([]);
  const [currentPlan, setCurrentPlan] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [horizon, setHorizon] = useState(3);

  const load = useCallback(async () => {
    try {
      const [nextStats, orderList, driverList, plan, alertList] = await Promise.all([
        api.stats(),
        api.orders(),
        api.drivers(),
        api.currentPlan(),
        api.alerts("?resolved=false"),
      ]);
      setStats(nextStats);
      setOrders(orderList);
      setDriverRecords(driverList);
      setCurrentPlan(plan?.plan ?? null);
      setAlerts(alertList);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runAction = async (fn, message) => {
    setBusy(true);
    try {
      await fn();
      toast.success(message);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const plan = currentPlan;
  const period = stats?.period ?? plan?.periodStart
    ? { start: plan?.periodStart ?? stats?.period?.start, end: plan?.periodEnd ?? stats?.period?.end }
    : null;

  /* ---------------------------------------------------------- aggregations */

  const derived = useMemo(() => {
    const periodDays = plan?.days?.length
      ? plan.days.map((day) => day.date)
      : eachDay(period?.start, period?.end);
    const periodStart = period?.start || todayISO();
    const periodEnd = period?.end || addDaysISO(todayISO(), 2);

    const inPeriod = orders.filter(
      (order) => order.deadlineDate >= periodStart && order.deadlineDate <= periodEnd
    );

    const statusCounts = countBy(inPeriod, (order) => order.status);
    const priorityCounts = countBy(inPeriod, (order) => order.priority);

    const statusData = ["pending", "assigned", "delivered"].map((status) => ({
      status,
      label: STATUS_LABELS[status],
      value: statusCounts.get(status) || 0,
      color: STATUS_COLORS[status],
    }));

    const priorityData = PRIORITIES.map((priority) => ({
      label: priority,
      value: priorityCounts.get(priority) || 0,
      color: PRIORITY_COLORS[priority],
    }));

    // Orders per driver, from the plan's real assignments.
    const byDriver = new Map();
    for (const day of plan?.days || []) {
      for (const assignment of day.assignments || []) {
        const row = byDriver.get(assignment.driverId) || {
          name: assignment.driverName,
          value: 0,
          loadPct: 0,
        };
        row.value += assignment.orders?.length || 0;
        row.loadPct = Math.max(row.loadPct, assignment.utilization || 0);
        byDriver.set(assignment.driverId, row);
      }
    }
    const driverLoad = [...byDriver.values()]
      .sort((a, b) => b.value - a.value)
      .slice(0, 8)
      .map((row) => ({
        ...row,
        color: row.loadPct > 0.9 ? PRIORITY_COLORS.Medium : "#0B6358",
      }));

    // Utilisation and hours-used per day, straight from the plan days.
    const lineData = (plan?.days || []).map((day) => {
      const capacity = day.assignments.reduce((sum, a) => sum + (a.capacity || 0), 0);
      const load = day.assignments.reduce((sum, a) => sum + (a.totalSize || 0), 0);
      const hoursCapacity = day.assignments.reduce(
        (sum, a) => sum + (a.maxDailyHours || 0) * 60,
        0
      );
      const minutes = day.assignments.reduce((sum, a) => sum + (a.totalMinutes || 0), 0);
      return {
        label: shortDay(day.date),
        utilisation: capacity ? Math.round((load / capacity) * 100) : 0,
        hours: hoursCapacity ? Math.round((minutes / hoursCapacity) * 100) : 0,
      };
    });

    // Sparkline series.
    const orderSpark = periodDays.map((day) =>
      inPeriod.filter((order) => order.deadlineDate === day).length
    );
    const driverSpark = periodDays.map(
      (day) => driverRecords.filter((driver) => driver.availability?.[day] !== false).length
    );
    const utilSpark = (plan?.days || []).map((day) => {
      const capacity = day.assignments.reduce((sum, a) => sum + (a.capacity || 0), 0);
      const load = day.assignments.reduce((sum, a) => sum + (a.totalSize || 0), 0);
      return capacity ? Math.round((load / capacity) * 100) : 0;
    });
    const alertSpark = periodDays.map(
      (day) =>
        alerts.filter(
          (alert) =>
            alert.date === day ||
            String(alert.createdAt || "").slice(0, 10) === day
        ).length
    );

    const today = todayISO();
    const ordersToday = orders.filter((order) => order.deadlineDate === today).length;
    const driversToday = driverRecords.filter(
      (driver) => driver.availability?.[stats?.period?.start || today] !== false
    ).length;

    return {
      periodDays,
      inPeriod,
      statusData,
      priorityData,
      driverLoad,
      lineData,
      orderSpark,
      driverSpark,
      utilSpark,
      alertSpark,
      ordersToday,
      driversToday,
      priorityTotal: priorityData.reduce((sum, entry) => sum + entry.value, 0),
      activeDriverCount: positions.length || stats?.drivers?.availableToday || 0,
    };
  }, [
    orders,
    driverRecords,
    alerts,
    plan,
    period?.start,
    period?.end,
    positions.length,
    stats,
  ]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="card flex items-start justify-between gap-3 p-4">
              <div className="w-full space-y-2">
                <Skeleton className="h-2.5 w-20" />
                <Skeleton className="h-7 w-24" />
                <Skeleton className="h-2.5 w-16" />
                <Skeleton className="h-6 w-full" />
              </div>
              <Skeleton className="h-9 w-9 rounded-lg" />
            </div>
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonGrid cards={2} />
          <SkeletonGrid cards={2} />
        </div>
      </div>
    );
  }
  if (!stats) return null;

  const { orders: orderStats, drivers: driverStats, fleet, comparison } = stats;
  const assignedRatio = orderStats.inPeriod ? orderStats.assigned / orderStats.inPeriod : 0;
  const liveLink = role === "admin" ? "/admin/live" : "/dispatcher/live";

  return (
    <div className="space-y-4">
      {/* period banner */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-400">
            <CalendarIcon className="h-4 w-4" />
          </span>
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
              Active planning period
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {prettyDate(stats.period.start)} → {prettyDate(stats.period.end)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {stats.hasPlan ? (
            stats.stale ? (
              <Badge tone="warning">
                <AlertIcon className="h-3 w-3" /> Inputs changed
              </Badge>
            ) : (
              <Badge tone="success">
                <CheckIcon className="h-3 w-3" /> Plan up to date
              </Badge>
            )
          ) : (
            <Badge tone="neutral">No plan yet</Badge>
          )}
          <Button
            as={Link}
            to={role === "admin" ? "/admin/plan" : "/dispatcher/plan"}
            size="sm"
            variant={stats.hasPlan && !stats.stale ? "secondary" : "primary"}
          >
            <RouteIcon className="h-4 w-4" />
            {stats.hasPlan ? "Open planning board" : "Create a plan"}
          </Button>
        </div>
      </div>

      {/* KPI grid with sparklines */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Orders today"
          value={derived.ordersToday}
          sub={`${orderStats.inPeriod} orders in the period`}
          icon={PackageIcon}
          spark={derived.orderSpark}
          sparkColor="#0B6358"
        />
        <Kpi
          label="Active drivers"
          value={derived.activeDriverCount}
          sub={`${derived.driversToday} available on day 1`}
          icon={UsersIcon}
          tone="emerald"
          spark={derived.driverSpark}
          sparkColor="#10b981"
        />
        <Kpi
          label="Fleet utilisation"
          value={Math.round((stats.utilization || 0) * 100)}
          suffix="%"
          sub={`${fleet.vehicles} vehicles · ${fleet.capacity.toLocaleString("fr-FR")} kg/day`}
          icon={TruckIcon}
          tone="amber"
          spark={derived.utilSpark.length ? derived.utilSpark : undefined}
          sparkColor="#E8A33D"
        />
        <Kpi
          label="Open alerts"
          value={alerts.length}
          sub={
            alerts.length
              ? `${alerts.filter((alert) => alert.severity === "critical").length} critical`
              : "Nothing to resolve"
          }
          icon={AlertIcon}
          tone={alerts.length ? "rose" : "slate"}
          spark={derived.alertSpark}
          sparkColor="#D64545"
        />
      </div>

      {/* live status strip */}
      <Card className="overflow-hidden">
        <CardHeader
          icon={TruckIcon}
          title="Drivers right now"
          subtitle="Live simulated status from the plan clock. Pulsing dots are moving or alerting."
          action={
            <Button as={Link} to={liveLink} size="sm" variant="secondary">
              <RouteIcon className="h-4 w-4" /> Open live map
            </Button>
          }
        />
        <LiveStrip positions={positions} evaluations={liveEvaluations} to={liveLink} />
      </Card>

      {/* charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          icon={PackageIcon}
          title="Orders by status"
          subtitle="Where the period's orders stand right now."
          action={
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {derived.inPeriod.length} total
            </span>
          }
        >
          <StatusBarChart data={derived.statusData} />
        </ChartCard>

        <ChartCard
          icon={ShieldIcon}
          title="Orders by priority"
          subtitle="Same red / amber / teal system as the board and calendar."
          action={
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {derived.priorityTotal} total
            </span>
          }
        >
          <PriorityDonut data={derived.priorityData} />
        </ChartCard>

        <ChartCard
          icon={ClockIcon}
          title="Capacity & hours through the period"
          subtitle="Share of vehicle capacity and legal driving hours actually used each day."
          action={
            <div className="flex items-center gap-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-3 rounded-full bg-brand-600" /> capacity
              </span>
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-3 rounded-full bg-accent-500" /> hours
              </span>
            </div>
          }
        >
          {derived.lineData.length ? (
            <PeriodLineChart
              data={derived.lineData}
              series={[
                { key: "utilisation", name: "Capacity used", color: "#0B6358" },
                { key: "hours", name: "Hours used", color: "#E8A33D" },
              ]}
            />
          ) : (
            <ChartEmpty label="Generate a plan to see capacity and hours per day." />
          )}
        </ChartCard>

        {role === "admin" ? (
          <ChartCard
            icon={UsersIcon}
            title="Orders per driver"
            subtitle="Who is carrying the load. The tallest bar is the busiest route."
          >
            <DriverLoadBar data={derived.driverLoad} />
          </ChartCard>
        ) : (
          <ChartCard
            icon={ShieldIcon}
            title="Your scope"
            subtitle="What a dispatcher can do in this workspace."
          >
            <div className="flex h-full flex-col justify-center px-4">
              <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <li>· Create, edit and delete orders for the period.</li>
                <li>· Generate and recalculate the plan.</li>
                <li>· Read the fleet (drivers, vehicles) but not change it.</li>
                <li>· No access to accounts or planning weights.</li>
              </ul>
            </div>
          </ChartCard>
        )}
      </div>

      {/* fleet + weights */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={TruckIcon}
            title="Fleet utilisation"
            subtitle="Share of the capacity actually available in the period."
            action={
              <span className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                {pct(stats.utilization)}
              </span>
            }
          />
          <div className="space-y-4 px-5 py-4">
            <ProgressBar value={stats.utilization} tone={stats.utilization > 0.85 ? "amber" : "brand"} />

            <div className="grid grid-cols-3 gap-3 text-center">
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-50">{fleet.vehicles}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">vehicles</p>
              </div>
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {fleet.capacity.toLocaleString("fr-FR")}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">kg daily capacity</p>
              </div>
              <div>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-50">
                  {orderStats.delivered}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">delivered</p>
              </div>
            </div>

            {comparison && (
              <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] dark:bg-slate-800/50">
                <p className="font-semibold text-slate-700 dark:text-slate-200">
                  Against a FIFO baseline, this plan avoids{" "}
                  <span className="text-emerald-600 dark:text-emerald-400">
                    {comparison.deadlinesAvoided} missed deadline
                    {comparison.deadlinesAvoided === 1 ? "" : "s"}
                  </span>
                  .
                </p>
                <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                  FIFO: {comparison.naive.deadlinesMissed} late · Orkestr:{" "}
                  {comparison.optimized.deadlinesMissed} late · load imbalance{" "}
                  {pct(comparison.naive.utilizationGap)} vs {pct(comparison.optimized.utilizationGap)}
                </p>
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardHeader
            icon={SlidersIcon}
            title="Planning weights"
            subtitle="How deadline vs. priority are traded off."
          />
          <div className="space-y-3 px-5 py-4">
            <div>
              <div className="mb-1 flex justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span>Deadline</span>
                <span>{pct(stats.weights.deadline / (stats.weights.deadline + stats.weights.priority))}</span>
              </div>
              <ProgressBar value={stats.weights.deadline / (stats.weights.deadline + stats.weights.priority)} />
            </div>
            <div>
              <div className="mb-1 flex justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
                <span>Priority</span>
                <span>{pct(stats.weights.priority / (stats.weights.deadline + stats.weights.priority))}</span>
              </div>
              <ProgressBar
                value={stats.weights.priority / (stats.weights.deadline + stats.weights.priority)}
                tone="amber"
              />
            </div>

            {role === "admin" ? (
              <Button as={Link} to="/admin/settings" variant="secondary" size="sm" className="w-full">
                <SlidersIcon className="h-4 w-4" /> Adjust planning rules
              </Button>
            ) : (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Managed by the administrator. Dispatchers plan with the current weights.
              </p>
            )}
          </div>
        </Card>
      </div>

      {/* plan status + admin demo tools */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader icon={SparkIcon} title="Current plan" subtitle="Generated output, not stored by hand." />
          <div className="px-5 py-4">
            {stats.hasPlan ? (
              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  Generated at{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    {clockTime(stats.generatedAt)}
                  </span>{" "}
                  for {prettyDate(stats.period.start)} → {prettyDate(stats.period.end)}.
                </p>
                <p>
                  {orderStats.assigned} assigned · {orderStats.unassigned} unassigned · utilisation{" "}
                  {pct(stats.utilization)}
                </p>
                {stats.stale && (
                  <p className="flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                    <AlertIcon className="h-3.5 w-3.5" />
                    The inputs changed after this plan was generated.
                  </p>
                )}
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No plan yet. Open the planning board and pick a 1–7 day period to generate one.
              </p>
            )}
          </div>
        </Card>

        {role === "admin" && (
          <Card>
            <CardHeader
              icon={RefreshIcon}
              title="Demo data"
              subtitle="Keep the pitch alive: reseed the fleet, or restore the curated dataset."
            />
            <div className="flex flex-wrap gap-2 px-5 py-4">
              <Button variant="secondary" size="sm" onClick={() => setDemoOpen(true)} disabled={busy}>
                <SparkIcon className="h-4 w-4" /> Generate random fleet
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() =>
                  runAction(() => api.resetDemo(), "Curated demo data restored. Recalculate the plan.")
                }
              >
                <RefreshIcon className="h-4 w-4" /> Reset demo
              </Button>
            </div>
          </Card>
        )}
      </div>

      {/* demo modal */}
      <Modal
        open={demoOpen}
        onClose={() => setDemoOpen(false)}
        title="Generate a random fleet"
        subtitle="Replaces drivers, vehicles and orders. Accounts are kept."
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDemoOpen(false)} disabled={busy}>
              Cancel
            </Button>
            <Button
              disabled={busy}
              onClick={async () => {
                await runAction(
                  () => api.seedDemo(horizon),
                  "New random fleet generated. Open the planning board to plan it."
                );
                setDemoOpen(false);
              }}
            >
              {busy ? "Generating…" : "Generate"}
            </Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300">
          A new fleet of 3–8 drivers, matching vehicles and 15–60 orders will be created, with
          deadlines spread over the horizon below. The current plan is discarded.
        </p>
        <div className="mt-4">
          <label className="label">Planning horizon</label>
          <div className="flex gap-2">
            {[1, 2, 3, 5, 7].map((d) => (
              <Button
                key={d}
                type="button"
                size="sm"
                variant={horizon === d ? "primary" : "secondary"}
                onClick={() => setHorizon(d)}
              >
                {d}d
              </Button>
            ))}
          </div>
        </div>
      </Modal>
    </div>
  );
}
