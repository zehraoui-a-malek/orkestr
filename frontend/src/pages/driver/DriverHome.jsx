/**
 * Driver · My deliveries.
 *
 * Deliberately a single column, large touch targets: this is opened on a phone
 * in a truck cab. The driver can do exactly three things — read their route,
 * toggle availability, mark a delivery done. Everything else is read-only.
 *
 * The scoping is not cosmetic: every request below hits an endpoint that
 * derives the driver id from the JWT, never from a URL parameter.
 */
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api.js";
import { hoursLabel, kg, prettyDate } from "../../lib/format.js";
import {
  AlertIcon,
  CalendarIcon,
  CheckIcon,
  ClockIcon,
  PackageIcon,
  RefreshIcon,
  SendIcon,
  ShieldIcon,
  TrophyIcon,
  TruckIcon,
  WrenchIcon,
} from "../../components/icons.jsx";
import { InspectionBadge } from "../../components/inspection.jsx";
import {
  ChartCard,
  CountUp,
  DualBarChart,
  StarsTrendChart,
  shortDay,
} from "../../components/charts.jsx";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Modal,
  PriorityBadge,
  SkeletonCard,
  SkeletonList,
  ProgressBar,
  StatusBadge,
  useToast,
} from "../../components/ui.jsx";

function AvailabilityRow({ day, onToggle, busy }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-2.5 first:border-t-0 dark:border-slate-800">
      <div>
        <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
          {prettyDate(day.date)}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          {day.deliveries.length} deliver{day.deliveries.length === 1 ? "y" : "ies"} ·{" "}
          {hoursLabel(day.plannedMinutes)} planned
        </p>
      </div>
      <button
        type="button"
        disabled={busy}
        onClick={() => onToggle(day.date, !day.available)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${
          day.available ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-700"
        }`}
        role="switch"
        aria-checked={day.available}
        aria-label={`Availability on ${day.date}`}
      >
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
            day.available ? "left-[22px]" : "left-0.5"
          }`}
        />
      </button>
    </div>
  );
}

function Delivery({ order, onDeliver, busy }) {
  const delivered = order.status === "delivered";
  return (
    <div className="border-t border-slate-100 px-4 py-3 first:border-t-0 dark:border-slate-800">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-1 font-mono text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          {order.eta || "--:--"}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              {order.destination}
            </p>
            <PriorityBadge priority={order.priority} />
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {order.reference} · {kg(order.size)}
          </p>
          {!delivered && order.reasons?.length > 0 && (
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">
              {order.reasons[0]}
            </p>
          )}
        </div>

        {delivered ? (
          <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
            <CheckIcon className="h-4 w-4" />
          </span>
        ) : (
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => onDeliver(order)}>
            <CheckIcon className="h-3.5 w-3.5" /> Done
          </Button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ status control */

const STATUS_OPTIONS = [
  {
    id: "driving",
    label: "Driving",
    active: "border-transparent bg-brand-600 text-white shadow-sm",
  },
  {
    id: "resting",
    label: "Resting",
    active: "border-transparent bg-accent-500 text-white shadow-sm",
  },
  {
    id: "stopped",
    label: "Stopped",
    active: "border-transparent bg-slate-600 text-white shadow-sm",
  },
];

function StatusCard({ status, onSet, busy }) {
  const current = status?.current || "stopped";
  const continuous = Math.round(status?.continuousMinutes || 0);
  const untilBreak = status?.minutesUntilBreak;
  const alerts = status?.alerts || [];

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={ClockIcon}
        title="My status"
        subtitle="Self-reported. It drives the 4-hour continuous-driving and night-driving rules."
      />
      <div className="space-y-3 px-4 py-4">
        <div className="grid grid-cols-3 gap-2">
          {STATUS_OPTIONS.map((option) => {
            const active = current === option.id;
            return (
              <button
                key={option.id}
                type="button"
                disabled={busy}
                onClick={() => onSet(option.id)}
                aria-pressed={active}
                className={`rounded-lg border px-2 py-2.5 text-xs font-semibold transition disabled:opacity-50 ${
                  active
                    ? option.active
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        {current === "driving" && (
          <div className="rounded-lg bg-brand-50 px-3 py-2.5 text-[11px] text-brand-800 dark:bg-brand-950/40 dark:text-brand-300">
            <p className="flex items-center gap-1.5 font-semibold">
              <ClockIcon className="h-3.5 w-3.5" />
              {Number.isFinite(untilBreak) && untilBreak > 0
                ? `Mandatory break in ${untilBreak} min`
                : "Mandatory break is due now"}
            </p>
            <p className="mt-0.5 text-brand-700/80 dark:text-brand-400">
              {(continuous / 60).toFixed(1)}h continuous driving of the 4h limit.
            </p>
          </div>
        )}

        {alerts.length > 0 && (
          <ul className="space-y-1.5">
            {alerts.map((alert) => (
              <li
                key={`${alert.rule}-${alert.date}`}
                className="flex items-start gap-1.5 rounded-lg border border-alert-200 bg-alert-50 px-2.5 py-2 text-[11px] text-alert-800 dark:border-alert-900 dark:bg-alert-950/40 dark:text-alert-300"
              >
                <AlertIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-bold">{alert.title}.</span> {alert.message}
                </span>
              </li>
            ))}
          </ul>
        )}

        <p className="text-[10px] leading-relaxed text-slate-400">
          This is a self-reported log, not telematics. A break of 30 minutes or more resets the
          continuous-driving counter.
        </p>
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------ report issue */

const ISSUE_TYPES = [
  { id: "vehicle_breakdown", label: "Vehicle breakdown" },
  { id: "sick", label: "Sick" },
  { id: "unavailable", label: "Unavailable today" },
  { id: "personal_emergency", label: "Personal emergency" },
  { id: "other", label: "Other" },
];

function ReportIssueModal({ days, onSubmit, onClose, busy }) {
  const [type, setType] = useState("vehicle_breakdown");
  const [date, setDate] = useState(days[0]?.date || "");
  const [orderIds, setOrderIds] = useState([]);
  const [note, setNote] = useState("");

  const deliveries = days.find((d) => d.date === date)?.deliveries || [];

  const toggleOrder = (id) => {
    setOrderIds((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    );
  };

  const submit = () => {
    onSubmit({
      type,
      affectedDate: date,
      // Empty list means "the whole day", which is what the API expects.
      affectedOrderIds: orderIds,
      note,
    });
  };

  return (
    <Modal
      open
      onClose={onClose}
      title="Report an issue"
      subtitle="Dispatch sees this immediately. They can acknowledge it and reassign your stops."
      width="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !date}>
            <SendIcon className="h-4 w-4" /> {busy ? "Sending…" : "Send to dispatch"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="What happened?">
          <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
            {ISSUE_TYPES.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>

        <Field label="Which day?">
          <select
            className="input"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setOrderIds([]);
            }}
          >
            {days.map((day) => (
              <option key={day.date} value={day.date}>
                {prettyDate(day.date)} · {day.deliveries.length} stop
                {day.deliveries.length === 1 ? "" : "s"}
              </option>
            ))}
          </select>
        </Field>

        <div>
          <p className="label">Which stops? (leave all unchecked for the whole day)</p>
          {deliveries.length === 0 ? (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-[11px] text-slate-500 dark:bg-slate-800/50 dark:text-slate-400">
              No stops planned that day — the issue will mark the whole day.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {deliveries.map((order) => (
                <li key={order.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs dark:border-slate-700">
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-brand-600"
                      checked={orderIds.includes(order.id)}
                      onChange={() => toggleOrder(order.id)}
                    />
                    <span className="font-mono text-[11px] text-slate-400">{order.eta || "--:--"}</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-200">
                      {order.destination}
                    </span>
                    <span className="ml-auto text-[10px] text-slate-400">{order.reference}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        <Field label="Note (optional)">
          <textarea
            className="input min-h-[72px] resize-y"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            placeholder="Flat tyre on the RN5, waiting for assistance."
          />
        </Field>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ rewards card */

function RewardsCard({ rewards }) {
  if (!rewards) return null;
  const hasTiers = (rewards.rules || []).length > 0;
  const recent = rewards.recent || [];

  return (
    <Card className="overflow-hidden">
      <CardHeader
        icon={TrophyIcon}
        title="My rewards"
        subtitle="Stars from delivered orders this month. Informational only — no payment is processed."
      />
      <div className="space-y-3 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
              <CountUp value={rewards.totalStars} />
              <span className="ml-1 text-lg text-accent-500">★</span>
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {rewards.deliveries} deliver{rewards.deliveries === 1 ? "y" : "ies"} · avg{" "}
              {rewards.averageStars} ★
            </p>
          </div>
          {rewards.reached ? (
            <Badge tone="success">
              <CheckIcon className="h-3 w-3" /> {rewards.reached.label}
            </Badge>
          ) : rewards.next ? (
            <Badge tone="brand">{rewards.next.starsRequired} ★ tier</Badge>
          ) : (
            <Badge tone="neutral">No tier set</Badge>
          )}
        </div>

        {hasTiers && (
          <div>
            <ProgressBar
              value={rewards.progress || 0}
              tone={rewards.reached ? "emerald" : "brand"}
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {rewards.next
                ? `${rewards.starsToNext} ★ to ${rewards.next.label}`
                : rewards.reached
                  ? "You have reached the highest configured tier."
                  : "Your dispatcher has not configured reward tiers yet."}
            </p>
          </div>
        )}

        {recent.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Recent deliveries
            </p>
            {recent.slice(0, 4).map((rating) => (
              <div
                key={rating.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] dark:bg-slate-800/50"
              >
                <span className="truncate text-slate-600 dark:text-slate-300">
                  {rating.orderReference || rating.orderId}
                </span>
                <span className="shrink-0 font-semibold text-slate-800 dark:text-slate-100">
                  {rating.starsEarned}/{rating.maxStars || 5} ★
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

export default function DriverHome() {
  const toast = useToast();
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setSummary(await api.driverSummary());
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

  const toggleAvailability = async (date, available) => {
    setBusy(true);
    try {
      await api.setAvailability(date, available);
      // Optimistic-ish: refetch so the "stale plan" flag is accurate.
      await load();
      toast.success(available ? "Marked available" : "Marked unavailable");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const markDelivered = async (order) => {
    setBusy(true);
    try {
      await api.setOrderStatus(order.id, "delivered");
      await load();
      toast.success(`${order.reference} marked as delivered`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status) => {
    setBusy(true);
    try {
      await api.setDriverStatus(status);
      await load();
      toast.success(`Status set to ${status}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const reportIssue = async (payload) => {
    setBusy(true);
    try {
      await api.reportIssue(payload);
      setIssueOpen(false);
      await load();
      toast.success("Issue sent to dispatch");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <SkeletonCard />
        <div className="card overflow-hidden">
          <SkeletonList rows={5} />
        </div>
      </div>
    );
  }
  if (!summary) return null;

  const { driver, vehicle, days, period, totals, hasPlan, stale, status, openIssues, inspection, rewards } = summary;

  const starsTrend = [...(rewards?.recent || [])]
    .reverse()
    .map((rating) => {
      const day = shortDay(String(rating.deliveredAt || "").slice(0, 10));
      // Two deliveries on the same day would otherwise share an x-axis label.
      // Add the delivery time so each point is identifiable.
      const time = rating.deliveredAt
        ? new Date(rating.deliveredAt).toLocaleTimeString("en-GB", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
          })
        : "";
      return {
        label: time ? `${day} · ${time}` : day || rating.orderReference || "",
        stars: rating.starsEarned ?? 0,
      };
    });

  const completionData = days.map((day) => ({
    label: shortDay(day.date),
    assigned: day.deliveries.length,
    completed: day.deliveries.filter((order) => order.status === "delivered").length,
  }));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* profile card */}
      <Card className="overflow-hidden">
        <div className="flex items-start gap-3 px-4 py-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-600 text-white">
            <TruckIcon className="h-5 w-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50">{driver.name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {vehicle ? `${vehicle.label} · ${kg(vehicle.capacity)}` : "No vehicle assigned"}
            </p>
          </div>
          <Badge tone="brand">{driver.maxDailyHours}h / day</Badge>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-200 border-t border-slate-200 dark:divide-slate-800 dark:border-slate-800">
          <div className="px-3 py-2.5 text-center">
            <p className="text-lg font-bold text-slate-900 dark:text-slate-50">
              <CountUp value={totals.deliveries} />
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">deliveries</p>
          </div>
          <div className="px-3 py-2.5 text-center">
            <p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">
              <CountUp value={totals.delivered} />
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">done</p>
          </div>
          <div className="px-3 py-2.5 text-center">
            <p className="text-lg font-bold text-slate-900 dark:text-slate-50">
              <CountUp value={totals.plannedHours} decimals={1} suffix="h" />
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">planned</p>
          </div>
        </div>
      </Card>

      <StatusCard status={status} onSet={setStatus} busy={busy} />

      <RewardsCard rewards={rewards} />

      <ChartCard
        icon={TrophyIcon}
        title="My month in stars"
        subtitle="Stars earned per delivery this month. Five is a clean delivery."
        height={160}
      >
        <StarsTrendChart data={starsTrend} />
      </ChartCard>

      <ChartCard
        icon={PackageIcon}
        title="Completed vs assigned"
        subtitle="Per day, this planning period. The gap is what is still on the road."
        height={170}
        action={
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
            {totals.delivered}/{totals.deliveries} done
          </span>
        }
      >
        <DualBarChart
          data={completionData}
          series={[
            { key: "assigned", name: "Assigned", color: "#94a3b8" },
            { key: "completed", name: "Completed", color: "#0B6358" },
          ]}
        />
      </ChartCard>

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent-100 text-accent-700 dark:bg-accent-900/40 dark:text-accent-300">
              <WrenchIcon className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                Something wrong today?
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Report a breakdown, illness or delay. Dispatch sees it live and can reassign your
                stops.
                {openIssues?.length > 0 && (
                  <span className="ml-1 font-semibold text-accent-700 dark:text-accent-300">
                    {openIssues.length} open report{openIssues.length === 1 ? "" : "s"}.
                  </span>
                )}
              </p>
            </div>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setIssueOpen(true)}>
            <WrenchIcon className="h-3.5 w-3.5" /> Report an issue
          </Button>
        </div>
      </Card>

      {!hasPlan && (
        <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
          No plan has been published for {prettyDate(period.start)} → {prettyDate(period.end)} yet.
          You can still confirm your availability below.
        </div>
      )}

      {stale && hasPlan && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
          Your schedule may change: the dispatcher edited inputs after this plan was generated.
        </div>
      )}

      {/* availability */}
      <Card className="overflow-hidden">
        <CardHeader
          icon={CalendarIcon}
          title="My availability"
          subtitle="Toggle a day off before the dispatcher recalculates."
        />
        {days.map((day) => (
          <AvailabilityRow
            key={day.date}
            day={day}
            onToggle={toggleAvailability}
            busy={busy}
          />
        ))}
      </Card>

      {/* deliveries by day */}
      {days.map((day) => (
        <Card key={day.date} className="overflow-hidden">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                <PackageIcon className="h-4 w-4" />
              </span>
              <div>
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {prettyDate(day.date)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {day.deliveries.length} stop{day.deliveries.length === 1 ? "" : "s"} ·{" "}
                  {kg(day.totalSize)}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                {hoursLabel(day.plannedMinutes)} / {driver.maxDailyHours}h
              </p>
              <div className="mt-1 w-24">
                <ProgressBar
                  value={day.plannedMinutes / (driver.maxDailyHours * 60)}
                  tone={day.plannedMinutes / (driver.maxDailyHours * 60) > 0.9 ? "rose" : "emerald"}
                />
              </div>
            </div>
          </div>

          {!day.available && (
            <p className="bg-slate-50 px-4 py-2 text-[11px] font-medium text-slate-500 dark:bg-slate-800/40 dark:text-slate-400">
              You are marked unavailable on this day.
            </p>
          )}

          {day.deliveries.length === 0 ? (
            <p className="px-4 py-5 text-center text-[11px] text-slate-400">
              No deliveries planned.
            </p>
          ) : (
            day.deliveries.map((order) => (
              <Delivery
                key={order.id}
                order={order}
                onDeliver={markDelivered}
                busy={busy}
              />
            ))
          )}
        </Card>
      ))}

      {/* compliance */}
      <Card className="overflow-hidden">
        <CardHeader
          icon={ShieldIcon}
          title="My compliance"
          subtitle="Read-only. Calculated from legal limits and safety status."
        />
        <div className="space-y-3 px-4 py-4">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-600 dark:text-slate-300">
              <span>Compliance score</span>
              <span className="font-bold">{driver.complianceScore} / 100</span>
            </div>
            <ProgressBar
              value={driver.complianceScore / 100}
              tone={
                driver.complianceScore >= 85
                  ? "emerald"
                  : driver.complianceScore >= 70
                    ? "amber"
                    : "rose"
              }
            />
          </div>

          {inspection && (
            <div className="rounded-lg border border-slate-200 px-3 py-2.5 dark:border-slate-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Vehicle safety inspection
                </p>
                <InspectionBadge inspection={inspection} />
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {inspection.reason}
              </p>
              {inspection.expiringSoon?.length > 0 && (
                <p className="mt-1 text-[11px] font-medium text-accent-700 dark:text-accent-300">
                  Renewal needed soon: {inspection.expiringSoon.join(", ")}.
                </p>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
              <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Legal limit
              </p>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {driver.maxDailyHours}h / day
              </p>
            </div>
            <div className="rounded-lg bg-slate-50 px-3 py-2 dark:bg-slate-800/50">
              <p className="text-[10px] uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Remaining today
              </p>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {Math.max(0, days[0]?.remainingHours ?? driver.maxDailyHours).toFixed(1)}h
              </p>
            </div>
          </div>

          <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ClockIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Hours are estimates from the planning time model, not live telemetry. Contact your
            dispatcher if a delay makes the day infeasible.
          </p>
        </div>
      </Card>

      <div className="flex items-center justify-between px-1 pb-4">
        <p className="text-[11px] text-slate-400">
          Period {prettyDate(period.start)} → {prettyDate(period.end)}
        </p>
        <Button variant="ghost" size="sm" onClick={load}>
          <RefreshIcon className="h-3.5 w-3.5" /> Refresh
        </Button>
      </div>

      {issueOpen && (
        <ReportIssueModal
          days={days}
          onSubmit={reportIssue}
          onClose={() => setIssueOpen(false)}
          busy={busy}
        />
      )}
    </div>
  );
}
