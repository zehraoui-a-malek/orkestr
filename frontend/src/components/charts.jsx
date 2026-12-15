/**
 * Shared chart + count-up toolkit.
 *
 * One place owns every colour, tooltip and responsive wrapper so the three
 * role dashboards, the calendar and the live page all read as one system.
 * Recharts is the only charting library in the app by design.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart,
  Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

/* ------------------------------------------------------------------ colours */

/**
 * The priority system is red → amber → teal everywhere: chips, the board,
 * the calendar heat cells and every chart. High uses the alert red because it
 * is the same "act now" signal a compliance alert carries.
 */
export const PRIORITY_COLORS = {
  High: "#D64545",
  Medium: "#E8A33D",
  Low: "#0B6358",
};

export const STATUS_COLORS = {
  pending: "#94a3b8",
  assigned: "#0B6358",
  delivered: "#10b981",
};

export const STATUS_LABELS = {
  pending: "Pending",
  assigned: "Assigned",
  delivered: "Delivered",
};

export const CHART = {
  brand: "#0B6358",
  brandSoft: "#6fb7a9",
  amber: "#E8A33D",
  alert: "#D64545",
  emerald: "#10b981",
  grid: "#E4E1D8",
  gridDark: "#2C2D33",
  axis: "#64748b",
  axisDark: "#94a3b8",
};

/** Re-read the theme class so charts stay legible in dark mode. */
export function useChartTheme() {
  const read = () => {
    if (typeof document === "undefined") return false;
    return document.documentElement.classList.contains("dark");
  };
  const [dark, setDark] = useState(read);

  useEffect(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => setDark(read()));
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  return useMemo(
    () => ({
      dark,
      grid: dark ? CHART.gridDark : CHART.grid,
      axis: dark ? CHART.axisDark : CHART.axis,
    }),
    [dark]
  );
}

/* ------------------------------------------------------------- count-up KPI */

const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);

/**
 * Animated number: 0 → value over ~800 ms, and value → next value on update.
 * Non-numeric children (already-formatted strings, "—", ratios) pass through.
 */
export function CountUp({
  value,
  duration = 800,
  decimals = 0,
  prefix = "",
  suffix = "",
  className = "",
}) {
  const numeric = typeof value === "number" && Number.isFinite(value);
  const [display, setDisplay] = useState(numeric ? 0 : value);
  const fromRef = useRef(0);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!numeric) {
      setDisplay(value);
      return undefined;
    }

    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const from = fromRef.current;
    const to = value;

    if (reduce) {
      fromRef.current = to;
      setDisplay(to);
      return undefined;
    }

    let start = null;
    const step = (timestamp) => {
      if (start === null) start = timestamp;
      const progress = Math.min(1, (timestamp - start) / duration);
      const next = from + (to - from) * easeOutCubic(progress);
      setDisplay(next);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        fromRef.current = to;
        setDisplay(to);
      }
    };

    rafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafRef.current);
  }, [value, numeric, duration]);

  if (!numeric) return <span className={className}>{display}</span>;

  const formatted =
    decimals > 0
      ? Number(display).toFixed(decimals)
      : Math.round(Number(display)).toLocaleString("fr-FR");

  return (
    <span className={className}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}

/* --------------------------------------------------------------- sparkline */

export function Sparkline({
  data = [],
  color = CHART.brand,
  height = 34,
  dataKey = "value",
  fill = true,
}) {
  if (!data.length) {
    return <div style={{ height }} className="w-full rounded bg-slate-100/70 dark:bg-slate-800/40" />;
  }
  return (
    <div style={{ height }} className="w-full" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
          {fill && (
            <defs>
              <linearGradient id={`spark-${color.replace("#", "")}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.28} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
          )}
          <Area
            type="monotone"
            dataKey={dataKey}
            stroke={color}
            strokeWidth={1.6}
            fill={fill ? `url(#spark-${color.replace("#", "")})` : "none"}
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ------------------------------------------------------------ chart shell */

export function ChartCard({ title, subtitle, icon: Icon, action, children, className = "", height = 220 }) {
  return (
    <div className={`card overflow-hidden ${className}`}>
      <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-start gap-3">
          {Icon && (
            <span className="mt-0.5 grid h-8 w-8 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-950/60 dark:text-brand-400">
              <Icon className="h-4 w-4" />
            </span>
          )}
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
            )}
          </div>
        </div>
        {action}
      </div>
      <div className="px-2 py-3" style={{ height }}>
        {children}
      </div>
    </div>
  );
}

export function ChartEmpty({ label = "No data for this period yet." }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center">
      <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
      <p className="text-[11px] text-slate-400 dark:text-slate-500">{label}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- tooltip */

export function ChartTooltip({ active, payload, label, unit = "", labelMap }) {
  if (!active || !payload?.length) return null;
  const title = labelMap ? labelMap[label] ?? label : label;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] shadow-lg dark:border-slate-700 dark:bg-slate-900">
      {title !== undefined && title !== "" && (
        <p className="mb-1 font-bold text-slate-700 dark:text-slate-200">{title}</p>
      )}
      <ul className="space-y-0.5">
        {payload.map((entry) => (
          <li key={entry.dataKey ?? entry.name} className="flex items-center gap-1.5">
            <span
              className="h-2 w-2 rounded-full"
              style={{ background: entry.color || entry.payload?.color || CHART.brand }}
            />
            <span className="text-slate-500 dark:text-slate-400">{entry.name}</span>
            <span className="ml-auto font-semibold text-slate-800 dark:text-slate-100">
              {entry.value}
              {unit}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ charts */

const AXIS_PROPS = (theme) => ({
  tick: { fill: theme.axis, fontSize: 10 },
  axisLine: false,
  tickLine: false,
});

export function StatusBarChart({ data = [], height = 220 }) {
  const theme = useChartTheme();
  if (!data.some((entry) => entry.value > 0)) return <ChartEmpty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 12, left: -14, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 4" />
        <XAxis dataKey="label" {...AXIS_PROPS(theme)} />
        <YAxis allowDecimals={false} {...AXIS_PROPS(theme)} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(148,163,184,0.12)" }} />
        <Bar dataKey="value" name="Orders" radius={[6, 6, 0, 0]} maxBarSize={54} isAnimationActive={false}>
          {data.map((entry, index) => (
            <Cell key={entry.status ?? entry.label ?? index} fill={entry.color} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function PriorityDonut({ data = [], height = 220, centerLabel = "orders" }) {
  const total = data.reduce((sum, entry) => sum + entry.value, 0);
  if (!total) return <ChartEmpty />;
  return (
    <div className="relative h-full w-full">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Tooltip content={<ChartTooltip />} />
          <Pie
            data={data}
            dataKey="value"
            nameKey="label"
            innerRadius="58%"
            outerRadius="82%"
            paddingAngle={2}
            stroke="none"
            isAnimationActive={false}
          >
            {data.map((entry) => (
              <Cell key={entry.label} fill={entry.color} />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          {total}
        </span>
        <span className="text-[10px] uppercase tracking-wide text-slate-400">{centerLabel}</span>
      </div>
    </div>
  );
}

export function DriverLoadBar({ data = [], height = 220 }) {
  const theme = useChartTheme();
  if (!data.length) return <ChartEmpty label="No driver has stops in this plan yet." />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={data}
        layout="vertical"
        margin={{ top: 4, right: 18, left: 4, bottom: 0 }}
      >
        <CartesianGrid horizontal={false} stroke={theme.grid} strokeDasharray="3 4" />
        <XAxis type="number" allowDecimals={false} {...AXIS_PROPS(theme)} />
        <YAxis
          type="category"
          dataKey="name"
          width={82}
          {...AXIS_PROPS(theme)}
        />
        <Tooltip content={<ChartTooltip unit=" stops" />} cursor={{ fill: "rgba(148,163,184,0.12)" }} />
        <Bar dataKey="value" name="Stops" radius={[0, 6, 6, 0]} maxBarSize={16} isAnimationActive={false}>
          {data.map((entry) => (
            <Cell key={entry.name} fill={entry.color || CHART.brand} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function PeriodLineChart({ data = [], series = [], height = 220, unit = "%" }) {
  const theme = useChartTheme();
  if (!data.length) return <ChartEmpty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 8, right: 14, left: -16, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 4" />
        <XAxis dataKey="label" {...AXIS_PROPS(theme)} />
        <YAxis domain={[0, 100]} {...AXIS_PROPS(theme)} />
        <Tooltip content={<ChartTooltip unit={unit} />} />
        {series.map((line) => (
          <Line
            key={line.key}
            type="monotone"
            dataKey={line.key}
            name={line.name}
            stroke={line.color}
            strokeWidth={2}
            dot={{ r: 2.5, strokeWidth: 0, fill: line.color }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Two-series bar chart (e.g. assigned vs completed). */
export function DualBarChart({ data = [], series = [], height = 220, unit = "" }) {
  const theme = useChartTheme();
  if (!data.some((entry) => (entry.assigned || 0) + (entry.completed || 0) > 0)) {
    return <ChartEmpty label="No deliveries in this period." />;
  }
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 4" />
        <XAxis dataKey="label" {...AXIS_PROPS(theme)} />
        <YAxis allowDecimals={false} width={26} {...AXIS_PROPS(theme)} />
        <Tooltip content={<ChartTooltip unit={unit} />} cursor={{ fill: "rgba(148,163,184,0.12)" }} />
        {series.map((entry) => (
          <Bar
            key={entry.key}
            dataKey={entry.key}
            name={entry.name}
            fill={entry.color}
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Stars earned per delivery, 0–5 scale. */
export function StarsTrendChart({ data = [], height = 150 }) {
  const theme = useChartTheme();
  if (!data.length) return <ChartEmpty label="No rated deliveries yet this month." />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 10, right: 14, left: 0, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 4" />
        <XAxis dataKey="label" interval="preserveStartEnd" {...AXIS_PROPS(theme)} />
        <YAxis
          domain={[0, 5]}
          ticks={[0, 1, 2, 3, 4, 5]}
          interval={0}
          width={24}
          allowDecimals={false}
          {...AXIS_PROPS(theme)}
        />
        <Tooltip content={<ChartTooltip unit=" ★" />} />
        <Line
          type="monotone"
          dataKey="stars"
          name="Stars"
          stroke={CHART.amber}
          strokeWidth={2}
          dot={{ r: 2.5, strokeWidth: 0, fill: CHART.amber }}
          activeDot={{ r: 4 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Prominent per-day histogram used by the orders mini-analytics row. */
export function OrdersPerDayChart({ data = [], height = 150 }) {
  const theme = useChartTheme();
  if (!data.some((entry) => entry.value > 0)) return <ChartEmpty label="No orders in this period." />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke={theme.grid} strokeDasharray="3 4" />
        <XAxis dataKey="label" {...AXIS_PROPS(theme)} />
        <YAxis allowDecimals={false} width={28} {...AXIS_PROPS(theme)} />
        <Tooltip content={<ChartTooltip />} cursor={{ fill: "rgba(148,163,184,0.12)" }} />
        <Bar dataKey="value" name="Orders" radius={[5, 5, 0, 0]} maxBarSize={34} isAnimationActive={false}>
          {data.map((entry) => (
            <Cell
              key={entry.key}
              fill={entry.value === 0 ? "#cbd5e1" : entry.color || CHART.brand}
            />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ------------------------------------------------------------ aggregation */

export function countBy(items, keyFn) {
  const map = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (key === undefined || key === null) continue;
    map.set(key, (map.get(key) || 0) + 1);
  }
  return map;
}

export function shortDay(iso) {
  if (!iso) return "";
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return String(iso).slice(5);
  return date.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}
