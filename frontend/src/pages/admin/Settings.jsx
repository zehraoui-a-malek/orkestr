/**
 * Admin · Planning rules.
 *
 * The two sliders are the company's "priority credentials": they decide how
 * the ranking score trades deadline urgency against order priority. The engine
 * normalises them to sum to 1, and the preview below uses exactly that formula
 * so the admin sees the consequence before saving.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../lib/api.js";
import { pct } from "../../lib/format.js";
import {
  AlertIcon,
  CheckIcon,
  ClockIcon,
  InfoIcon,
  RouteIcon,
  SlidersIcon,
  SparkIcon,
} from "../../components/icons.jsx";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Field,
  PageLoader,
  ProgressBar,
  useToast,
} from "../../components/ui.jsx";

/** Mirrors scoreOrder() in the backend engine. */
function score(priorityScore, urgency, weights) {
  const total = weights.deadline + weights.priority || 1;
  return (weights.deadline / total) * urgency + (weights.priority / total) * priorityScore;
}

export default function Settings() {
  const toast = useToast();
  const [weights, setWeights] = useState(null);
  const [timeModel, setTimeModel] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const data = await api.settings();
        setWeights({ deadline: data.weights.deadline, priority: data.weights.priority });
        setTimeModel(data.timeModel);
      } catch (err) {
        toast.error(err.message);
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading || !weights) return <PageLoader label="Loading planning rules…" />;

  const total = weights.deadline + weights.priority || 1;
  const normalized = {
    deadline: weights.deadline / total,
    priority: weights.priority / total,
  };
  const bothZero = weights.deadline + weights.priority === 0;

  const save = async () => {
    setSaving(true);
    try {
      const data = await api.saveSettings(weights);
      setWeights({ deadline: data.weights.deadline, priority: data.weights.priority });
      toast.success("Planning rules saved. Recalculate the plan to apply them.");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  // Two reference orders, so the effect of the sliders is concrete.
  const sample = [
    { label: "Low priority · due today", p: 0, urgency: 1 },
    { label: "High priority · due on the last day", p: 1, urgency: 0 },
    { label: "High priority · due today", p: 1, urgency: 1 },
  ].map((s) => ({ ...s, value: score(s.p, s.urgency, weights) }));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader
          icon={SlidersIcon}
          title="Ranking weights"
          subtitle="How strongly deadline urgency and priority level drive the order in which orders are planned."
        />
        <div className="space-y-5 px-5 py-4">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Deadline weight
              </label>
              <span className="text-xs font-bold text-brand-600 dark:text-brand-400">
                {weights.deadline.toFixed(2)} → {pct(normalized.deadline)}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={weights.deadline}
              onChange={(e) => setWeights({ ...weights, deadline: Number(e.target.value) })}
              className="w-full accent-brand-600"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Higher = orders due sooner are planned first, even if their priority is low.
            </p>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Priority weight
              </label>
              <span className="text-xs font-bold text-amber-600 dark:text-amber-400">
                {weights.priority.toFixed(2)} → {pct(normalized.priority)}
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={weights.priority}
              onChange={(e) => setWeights({ ...weights, priority: Number(e.target.value) })}
              className="w-full accent-amber-500"
            />
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Higher = High-priority orders jump ahead, even if their deadline is later.
            </p>
          </div>

          <div className="rounded-lg bg-slate-50 px-3 py-2.5 text-[11px] dark:bg-slate-800/50">
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              The engine normalises the two values to sum to 1.
            </p>
            <p className="mt-0.5 text-slate-500 dark:text-slate-400">
              Effective: deadline {pct(normalized.deadline)} · priority {pct(normalized.priority)}
            </p>
            <div className="mt-2 flex gap-1.5">
              <ProgressBar value={normalized.deadline} />
              <ProgressBar value={normalized.priority} tone="amber" />
            </div>
          </div>

          {bothZero && (
            <p className="flex items-center gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertIcon className="h-3.5 w-3.5" /> Both weights are zero — the server will reject
              this. Raise at least one.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <Button onClick={save} disabled={saving || bothZero}>
              {saving ? "Saving…" : "Save planning rules"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setWeights({ deadline: 0.6, priority: 0.4 })}
              disabled={saving}
            >
              Reset to 60 / 40
            </Button>
            <Button as={Link} to="/admin/plan" variant="ghost">
              <RouteIcon className="h-4 w-4" /> Open planning board
            </Button>
          </div>
        </div>
      </Card>

      <div className="space-y-4">
        <Card>
          <CardHeader
            icon={SparkIcon}
            title="What the current weights mean"
            subtitle="Score = wDeadline × deadline urgency + wPriority × priority score."
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="table-head">
                <tr>
                  <th className="px-4 py-2 font-semibold">Example order</th>
                  <th className="px-4 py-2 font-semibold">Ranking score</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sample.map((s) => (
                  <tr key={s.label}>
                    <td className="px-4 py-2 text-xs text-slate-600 dark:text-slate-300">{s.label}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <span className="w-10 text-xs font-bold text-slate-800 dark:text-slate-100">
                          {s.value.toFixed(2)}
                        </span>
                        <ProgressBar value={s.value} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t border-slate-200 px-4 py-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            Priority score: High = 1, Medium = 0.5, Low = 0. Deadline urgency: 1 on the first day of
            the period, 0 on the last day. With the default 60/40, a Low-priority order due today
            (0.60) still outranks a High-priority order due on the last day (0.40).
          </p>
        </Card>

        <Card>
          <CardHeader
            icon={ClockIcon}
            title="Time model"
            subtitle="Stated in the UI and the README because prospects always ask."
          />
          <div className="space-y-2 px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
            {timeModel ? (
              <>
                <div className="flex justify-between">
                  <span>Handling per stop</span>
                  <span className="font-semibold">{timeModel.serviceMinutes} min</span>
                </div>
                <div className="flex justify-between">
                  <span>Per 1,000 units of load</span>
                  <span className="font-semibold">+{timeModel.minutesPer1000Units} min</span>
                </div>
                <div className="flex justify-between">
                  <span>Travel per wilaya change</span>
                  <span className="font-semibold">{timeModel.travelMinutesPerWilayaChange} min</span>
                </div>
                <div className="flex justify-between">
                  <span>Route start</span>
                  <span className="font-semibold">
                    {String(Math.floor(timeModel.dayStartMinutes / 60)).padStart(2, "0")}:00
                  </span>
                </div>
              </>
            ) : (
              <p>Loading…</p>
            )}
            <p className="flex items-start gap-1.5 pt-1 text-[11px] text-slate-500 dark:text-slate-400">
              <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              There is no GPS or routing engine in this version. When real distance data arrives,
              only the travel function changes — the ranking and assignment logic stay identical.
            </p>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-start gap-2.5">
            <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <CheckIcon className="h-4 w-4" />
            </span>
            <p className="text-[11px] text-slate-600 dark:text-slate-300">
              Saved weights apply to the <strong>next</strong> plan generation. A plan already on
              screen keeps its original weights until you press{" "}
              <Link to="/admin/plan" className="font-semibold text-brand-600 underline dark:text-brand-400">
                Recalculate
              </Link>
              . <Badge tone="neutral">Regeneration is explicit</Badge>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
