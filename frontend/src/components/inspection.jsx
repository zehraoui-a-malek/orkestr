/**
 * Vehicle inspection UI.
 *
 * A human inspection recorded by an admin — not telemetry. The score shown
 * here is always the server's, and the dispatch gate is explained in plain
 * words next to it: a failed or missing inspection removes the driver from the
 * planning engine's candidate list.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api.js";
import { daysUntil, prettyDate, shortDate } from "../lib/format.js";
import {
  AlertIcon,
  CalendarIcon,
  CheckIcon,
  RefreshIcon,
  ShieldIcon,
  WrenchIcon,
} from "./icons.jsx";
import {
  Badge,
  Button,
  EmptyState,
  Field,
  Modal,
  PageLoader,
  ProgressBar,
  useToast,
} from "./ui.jsx";

export const INSPECTION_ITEM_META = [
  { key: "controleTechnique", label: "Contrôle technique", kind: "dated" },
  { key: "documents", label: "Registration & insurance", kind: "dated" },
  { key: "tires", label: "Tyres", kind: "boolean", note: true },
  { key: "firstAidKit", label: "First-aid kit", kind: "presence" },
  { key: "fireExtinguisher", label: "Fire extinguisher", kind: "presence" },
  { key: "bodywork", label: "Bodywork", kind: "boolean", note: true },
];

const TONE = { passed: "success", failed: "danger", missing: "warning" };
const LABEL = { passed: "Inspection passed", failed: "Inspection failed", missing: "Not inspected" };

export function inspectionTone(inspection) {
  return TONE[inspection?.status] || "neutral";
}

export function InspectionBadge({ inspection, className = "" }) {
  if (!inspection) return null;
  return (
    <Badge tone={inspectionTone(inspection)} className={className}>
      <ShieldIcon className="h-3 w-3" />
      {inspection.status === "missing"
        ? "Not inspected"
        : `${inspection.score}/100`}
    </Badge>
  );
}

/** A compact one-line explanation for a card. */
export function InspectionLine({ inspection }) {
  if (!inspection) return null;
  const consequence =
    inspection.status === "passed"
      ? "Eligible for dispatch"
      : "Blocked from dispatch until re-inspected";
  return (
    <div className="flex items-start gap-1.5 text-[11px] leading-relaxed">
      {inspection.status === "passed" ? (
        <CheckIcon className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <AlertIcon className="mt-0.5 h-3 w-3 shrink-0 text-alert-600 dark:text-alert-400" />
      )}
      <span className={inspection.status === "passed" ? "text-slate-500 dark:text-slate-400" : "text-alert-700 dark:text-alert-300"}>
        {inspection.reason} · <span className="font-semibold">{consequence}</span>
      </span>
    </div>
  );
}

function blankItems() {
  return {
    controleTechnique: { valid: true, expiryDate: "" },
    documents: { valid: true, expiryDate: "" },
    tires: { ok: true, note: "" },
    firstAidKit: { present: true },
    fireExtinguisher: { present: true },
    bodywork: { ok: true, note: "" },
  };
}

/** Client-side preview of the server's equal-weighted score. */
function previewScore(items) {
  const passed = INSPECTION_ITEM_META.filter((meta) => {
    const item = items[meta.key] || {};
    if (meta.kind === "dated") {
      return Boolean(item.valid && item.expiryDate && daysUntil(item.expiryDate) >= 0);
    }
    if (meta.kind === "presence") return Boolean(item.present);
    return Boolean(item.ok);
  }).length;
  return Math.round((passed / INSPECTION_ITEM_META.length) * 100);
}

/** ------------------------------------------------------------- checklist form */

function ChecklistForm({ items, setItems }) {
  const set = (key, patch) =>
    setItems((current) => ({ ...current, [key]: { ...current[key], ...patch } }));

  return (
    <div className="space-y-3">
      {INSPECTION_ITEM_META.map((meta) => {
        const item = items[meta.key];

        if (meta.kind === "dated") {
          return (
            <div
              key={meta.key}
              className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                    checked={item.valid}
                    onChange={(e) => set(meta.key, { valid: e.target.checked })}
                  />
                  {meta.label} valid
                </label>
                <div className="flex items-center gap-2">
                  <CalendarIcon className="h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="date"
                    className="input h-8 w-44 py-0 text-xs"
                    value={item.expiryDate || ""}
                    onChange={(e) => set(meta.key, { expiryDate: e.target.value })}
                  />
                </div>
              </div>
              {item.expiryDate && daysUntil(item.expiryDate) < 0 && (
                <p className="mt-1.5 text-[11px] font-medium text-alert-600 dark:text-alert-400">
                  This document is already expired — the vehicle will be blocked even if the score passes.
                </p>
              )}
            </div>
          );
        }

        const checked = meta.kind === "presence" ? item.present : item.ok;
        const onChange = (value) =>
          set(meta.key, meta.kind === "presence" ? { present: value } : { ok: value });

        return (
          <div key={meta.key} className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
              />
              {meta.label} {checked ? "present" : "missing / failed"}
            </label>
            {meta.note && (
              <input
                className="input mt-2 h-8 py-0 text-xs"
                placeholder="Note (optional): wear, damage…"
                value={item.note || ""}
                onChange={(e) => set(meta.key, { note: e.target.value })}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** ----------------------------------------------------------- inspection modal */

export function InspectionModal({ open, onClose, vehicle, onSaved }) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [items, setItems] = useState(blankItems);
  const [threshold, setThreshold] = useState(80);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    if (!vehicle?.id) return;
    setLoading(true);
    try {
      const detail = await api.vehicleInspection(vehicle.id);
      const latest = detail.history?.[0];
      if (latest) {
        setItems({
          controleTechnique: { ...blankItems().controleTechnique, ...latest.items?.controleTechnique },
          documents: { ...blankItems().documents, ...latest.items?.documents },
          tires: { ...blankItems().tires, ...latest.items?.tires },
          firstAidKit: { ...blankItems().firstAidKit, ...latest.items?.firstAidKit },
          fireExtinguisher: { ...blankItems().fireExtinguisher, ...latest.items?.fireExtinguisher },
          bodywork: { ...blankItems().bodywork, ...latest.items?.bodywork },
        });
        setThreshold(latest.passThreshold ?? 80);
      } else {
        setItems(blankItems());
        setThreshold(80);
      }
      setNote("");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [vehicle?.id, toast]);

  useEffect(() => {
    if (open) {
      setItems(blankItems());
      setNote("");
      load();
    }
  }, [open, load]);

  const score = useMemo(() => previewScore(items), [items]);

  const save = async () => {
    setSaving(true);
    try {
      const result = await api.createInspection({
        vehicleId: vehicle.id,
        items,
        passThreshold: Number(threshold),
        note,
      });
      toast.success(`Inspection recorded — ${result.summary.score}/100`);
      onSaved?.(result);
      onClose?.();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title="Vehicle safety inspection"
      subtitle={
        vehicle
          ? `${vehicle.label}${vehicle.plate ? ` · ${vehicle.plate}` : ""} — admin-entered checklist`
          : ""
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || loading}>
            {saving ? "Recording…" : "Record inspection"}
          </Button>
        </>
      }
    >
      {loading ? (
        <PageLoader label="Loading checklist…" />
      ) : (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 dark:bg-slate-800/60">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Computed score
              </p>
              <p className="text-lg font-bold text-slate-900 dark:text-slate-50">{score}/100</p>
            </div>
            <div className="w-40">
              <ProgressBar
                value={score / 100}
                tone={score >= Number(threshold) ? "emerald" : "rose"}
              />
              <p className="mt-1 text-right text-[11px] text-slate-500 dark:text-slate-400">
                Pass threshold {threshold}
              </p>
            </div>
          </div>

          <ChecklistForm items={items} setItems={setItems} />

          <div className="grid gap-3 sm:grid-cols-[140px,1fr]">
            <Field label="Pass threshold" hint="50–100">
              <input
                type="number"
                min="50"
                max="100"
                className="input"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
              />
            </Field>
            <Field label="Inspector note">
              <input
                className="input"
                placeholder="e.g. rear door repaired, re-inspected"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            The score is computed on the server from these six equal-weight checks. A failed
            inspection, an expired legal document or a missing record blocks the vehicle from
            dispatch — it is not just a warning.
          </p>
        </div>
      )}
    </Modal>
  );
}

/** ------------------------------------------------------------ history modal */

export function InspectionHistoryModal({ open, onClose, vehicle }) {
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!open || !vehicle?.id) return;
    let cancelled = false;
    setLoading(true);
    api
      .vehicleInspection(vehicle.id)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => toast.error(err.message))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, vehicle?.id, toast]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title="Inspection history"
      subtitle={vehicle ? `${vehicle.label}${vehicle.plate ? ` · ${vehicle.plate}` : ""}` : ""}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {loading ? (
        <PageLoader label="Loading history…" />
      ) : !detail?.history?.length ? (
        <EmptyState
          icon={WrenchIcon}
          title="No inspection on file"
          description="This vehicle cannot be dispatched until an admin records its first checklist inspection."
        />
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Current state
              </p>
              <InspectionBadge inspection={detail.current} />
            </div>
            <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
              {detail.current?.reason}
            </p>
          </div>

          {detail.history.map((record) => (
            <div
              key={record.id}
              className="rounded-xl border border-slate-200 p-3 dark:border-slate-800"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    {shortDate(String(record.inspectedAt).slice(0, 10))} · {record.inspectedBy}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {record.note || "No note"}
                  </p>
                </div>
                <InspectionBadge inspection={record.summary} />
              </div>
              <div className="mt-2 grid gap-1 sm:grid-cols-2">
                {(record.summary?.checks || []).map((check) => (
                  <div key={check.key} className="flex items-center gap-1.5 text-[11px]">
                    {check.ok ? (
                      <CheckIcon className="h-3 w-3 shrink-0 text-emerald-600" />
                    ) : (
                      <AlertIcon className="h-3 w-3 shrink-0 text-alert-600" />
                    )}
                    <span className="text-slate-600 dark:text-slate-300">{check.label}</span>
                    <span className="text-slate-400 dark:text-slate-500">
                      {check.expiryDate
                        ? `· ${prettyDate(check.expiryDate)}`
                        : check.reason}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** A small card used on the admin vehicles grid. */
export function InspectionPanel({ vehicle, onInspect, onHistory, canEdit = true }) {
  const inspection = vehicle.inspection;
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-slate-900/40">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
          <ShieldIcon className="h-3.5 w-3.5" />
          Safety inspection
        </div>
        <InspectionBadge inspection={inspection} />
      </div>
      <div className="mt-1.5">
        <InspectionLine inspection={inspection} />
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        {canEdit && (
          <Button size="sm" variant="subtle" onClick={() => onInspect?.(vehicle)}>
            <WrenchIcon className="h-3.5 w-3.5" /> Inspect
          </Button>
        )}
        <Button size="sm" variant="ghost" onClick={() => onHistory?.(vehicle)}>
          <RefreshIcon className="h-3.5 w-3.5" /> History
        </Button>
      </div>
    </div>
  );
}
