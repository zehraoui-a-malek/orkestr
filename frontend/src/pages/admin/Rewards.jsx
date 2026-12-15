/**
 * Admin · Driver rewards.
 *
 * Stars come from delivered orders (see backend `rewardsService.js`): clean
 * on-time delivery earns five, a late delivery or a compliance violation costs
 * points. Tiers are configured here and are INFORMATIONAL ONLY — the app
 * records that a driver reached one; it processes no payment.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import {
  AlertIcon,
  CheckIcon,
  EditIcon,
  PlusIcon,
  RefreshIcon,
  SparkIcon,
  TrashIcon,
  UsersIcon,
} from "../../components/icons.jsx";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  Field,
  Kpi,
  Modal,
  ProgressBar,
  SkeletonList,
  useToast,
} from "../../components/ui.jsx";

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(month) {
  if (!month) return "";
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-GB", { month: "long", year: "numeric" });
}

const money = (value) => `${Number(value || 0).toLocaleString("fr-FR")} DA`;

function RuleSummary({ rule }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge tone="brand">{rule.starsRequired} ★</Badge>
      <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
        {rule.label}
      </span>
      {rule.rewardType === "money" && rule.rewardValue > 0 && (
        <span className="text-[11px] text-slate-500 dark:text-slate-400">
          ({money(rule.rewardValue)})
        </span>
      )}
    </span>
  );
}

export default function Rewards() {
  const toast = useToast();
  const [month, setMonth] = useState(currentMonth);
  const [data, setData] = useState(null);
  const [rules, setRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    starsRequired: 30,
    rewardType: "money",
    rewardValue: 5000,
    label: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [summary, ruleList] = await Promise.all([
        api.rewardsSummary(month),
        api.rewardRules(),
      ]);
      setData(summary);
      setRules(ruleList);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [month, toast]);

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [month]);

  const openCreate = () => {
    setForm({ starsRequired: 30, rewardType: "money", rewardValue: 5000, label: "" });
    setEditing({});
  };

  const openEdit = (rule) => {
    setForm({
      starsRequired: rule.starsRequired,
      rewardType: rule.rewardType,
      rewardValue: rule.rewardValue,
      label: rule.label,
    });
    setEditing(rule);
  };

  const saveRule = async () => {
    setSaving(true);
    try {
      const payload = {
        starsRequired: Number(form.starsRequired),
        rewardType: form.rewardType,
        rewardValue: Number(form.rewardValue || 0),
        label: form.label,
      };
      if (editing?.id) {
        await api.updateRewardRule(editing.id, payload);
        toast.success("Reward tier updated");
      } else {
        await api.createRewardRule(payload);
        toast.success("Reward tier added");
      }
      setEditing(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const deleteRule = async () => {
    if (!deleting) return;
    setSaving(true);
    try {
      await api.deleteRewardRule(deleting.id);
      toast.success("Reward tier removed");
      setDeleting(null);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const rebuild = async () => {
    setRebuilding(true);
    try {
      const result = await api.rebuildRewards();
      toast.success(`Rebuilt ${result.rated} delivery rating${result.rated === 1 ? "" : "s"}`);
      await load();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setRebuilding(false);
    }
  };

  const board = data?.leaderboard || [];
  const topStars = useMemo(
    () => board.reduce((max, row) => Math.max(max, row.totalStars), 0),
    [board]
  );
  const reachedCount = board.filter((row) => row.reached).length;

  if (loading && !data) {
    return (
      <div className="space-y-4">
        <SkeletonList rows={5} />
        <div className="grid gap-4 xl:grid-cols-[1.6fr,1fr]">
          <SkeletonList rows={4} />
          <SkeletonList rows={3} />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Stars are earned per delivered order and reset monthly. Tier rewards are informational —
            no payment is processed in this MVP.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <Field label="Month" className="w-40">
            <input
              type="month"
              className="input h-9 py-0 text-xs"
              value={month}
              onChange={(e) => setMonth(e.target.value || currentMonth())}
            />
          </Field>
          <Button variant="secondary" size="sm" onClick={rebuild} disabled={rebuilding}>
            <RefreshIcon className={`h-3.5 w-3.5 ${rebuilding ? "animate-spin" : ""}`} />
            {rebuilding ? "Rebuilding…" : "Rebuild ratings"}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Kpi
          label="Stars this month"
          value={data?.totals?.stars ?? 0}
          sub={`${monthLabel(month)} across ${data?.totals?.deliveries ?? 0} deliveries`}
          icon={SparkIcon}
          tone="amber"
        />
        <Kpi
          label="Drivers"
          value={data?.totals?.drivers ?? 0}
          sub={`${reachedCount} reached a tier`}
          icon={UsersIcon}
        />
        <Kpi
          label="Top score"
          value={`${topStars} ★`}
          sub={board[0]?.driverName || "No deliveries yet"}
          icon={CheckIcon}
          tone="emerald"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.6fr,1fr]">
        <Card>
          <CardHeader
            title="Leaderboard"
            subtitle={`${monthLabel(month)} · sorted by stars, then average`}
            icon={SparkIcon}
            action={
              <Badge tone="neutral">{board.length} drivers</Badge>
            }
          />
          {board.length === 0 ? (
            <EmptyState
              icon={UsersIcon}
              title="No drivers yet"
              description="Add drivers and deliver orders to start earning stars."
            />
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {board.map((row, index) => (
                <div key={row.driverId} className="flex items-start gap-3 px-5 py-3">
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                      index === 0
                        ? "bg-accent-100 text-accent-800 dark:bg-accent-900/50 dark:text-accent-300"
                        : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                          {row.driverName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.providerName} · {row.deliveries} deliveries · avg {row.averageStars} ★
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                          {row.totalStars} ★
                        </p>
                        {row.reached ? (
                          <Badge tone="success">{row.reached.label}</Badge>
                        ) : row.next ? (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {row.starsToNext} ★ to {row.next.starsRequired}
                          </p>
                        ) : (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">No tier set</p>
                        )}
                      </div>
                    </div>
                    <div className="mt-2">
                      <ProgressBar
                        value={row.progress || 0}
                        tone={row.reached ? "emerald" : "brand"}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Reward tiers"
            subtitle="Admin-configured thresholds"
            icon={SparkIcon}
            action={
              <Button size="sm" onClick={openCreate}>
                <PlusIcon className="h-3.5 w-3.5" /> Add
              </Button>
            }
          />
          {rules.length === 0 ? (
            <EmptyState
              icon={SparkIcon}
              title="No reward tiers"
              description="Add a threshold such as 50 stars → 5 000 DA bonus."
              action={
                <Button size="sm" onClick={openCreate}>
                  <PlusIcon className="h-3.5 w-3.5" /> Add tier
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {[...rules]
                .sort((a, b) => a.starsRequired - b.starsRequired)
                .map((rule) => (
                  <div key={rule.id} className="flex items-start justify-between gap-2 px-5 py-3">
                    <RuleSummary rule={rule} />
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Edit tier"
                        onClick={() => openEdit(rule)}
                      >
                        <EditIcon className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Delete tier"
                        className="hover:text-alert-600"
                        onClick={() => setDeleting(rule)}
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
            </div>
          )}
          <div className="border-t border-slate-200 px-5 py-3 dark:border-slate-800">
            <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
              Reaching a tier records an achievement. It does not trigger a payment, payslip entry
              or bank transfer.
            </p>
          </div>
        </Card>
      </div>

      <Modal
        open={Boolean(editing)}
        onClose={() => setEditing(null)}
        title={editing?.id ? "Edit reward tier" : "New reward tier"}
        subtitle="A driver reaches the highest tier whose star requirement they meet."
        footer={
          <>
            <Button variant="secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={saveRule} disabled={saving}>
              {saving ? "Saving…" : editing?.id ? "Save tier" : "Add tier"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Stars required">
              <input
                type="number"
                min="1"
                className="input"
                value={form.starsRequired}
                onChange={(e) => setForm({ ...form, starsRequired: e.target.value })}
              />
            </Field>
            <Field label="Reward type">
              <select
                className="input"
                value={form.rewardType}
                onChange={(e) => setForm({ ...form, rewardType: e.target.value })}
              >
                <option value="money">Money (informational)</option>
                <option value="other">Other</option>
              </select>
            </Field>
          </div>
          {form.rewardType === "money" && (
            <Field label="Amount (DA)" hint="Recorded only. No payment is processed.">
              <input
                type="number"
                min="0"
                step="500"
                className="input"
                value={form.rewardValue}
                onChange={(e) => setForm({ ...form, rewardValue: e.target.value })}
              />
            </Field>
          )}
          <Field label="Label shown to drivers">
            <input
              className="input"
              placeholder="e.g. 5 000 DA monthly bonus"
              value={form.label}
              onChange={(e) => setForm({ ...form, label: e.target.value })}
            />
          </Field>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        title="Delete this reward tier?"
        width="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(null)} disabled={saving}>
              Keep
            </Button>
            <Button variant="danger" onClick={deleteRule} disabled={saving}>
              {saving ? "Deleting…" : "Delete tier"}
            </Button>
          </>
        }
      >
        {deleting && (
          <div className="flex items-start gap-3 rounded-lg bg-alert-50 p-3 dark:bg-alert-950/40">
            <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-alert-600 dark:text-alert-400" />
            <div className="text-xs text-alert-800 dark:text-alert-300">
              <p className="font-semibold">{deleting.label}</p>
              <p className="mt-0.5">
                Drivers who already reached it keep their stars; the tier simply stops being shown.
              </p>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
