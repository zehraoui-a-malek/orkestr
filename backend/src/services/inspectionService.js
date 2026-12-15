/**
 * ============================================================================
 *  Orkestr — vehicle inspection
 * ============================================================================
 *
 *  The Phase 1 `complianceScore` was a single number an admin typed in. That is
 *  too vague to defend ("why 74?") and too weak to block a dispatch. This
 *  module replaces it with a structured, admin-entered checklist — a human
 *  inspection recorded in the app, not a sensor reading and not telemetry.
 *
 *  The checklist is deliberately small and equal-weighted. Six checks, each
 *  worth 100/6 points, so the score is explainable in one sentence:
 *
 *      "Five of six checks passed → 83/100."
 *
 *  Two dated items (contrôle technique, documents) are also checked against
 *  their expiry date. An expired legal document blocks dispatch even if the
 *  arithmetic score would still clear the threshold — legality is not an
 *  average.
 *
 *  Pure functions only: no database, no HTTP, `now` is always a parameter.
 */

import { haversineKm, DEPOT } from "../lib/geo.js";

export const DEFAULT_PASS_THRESHOLD = 80;
/** Warn the admin this many days before a legal document expires. */
export const EXPIRY_WARNING_DAYS = 30;

/**
 * The checklist, in display order. `kind` tells the UI which control to render.
 * Equal weights: the prompt explicitly says not to over-engineer the formula.
 */
export const INSPECTION_ITEMS = [
  { key: "controleTechnique", label: "Contrôle technique", kind: "dated" },
  { key: "documents", label: "Registration & insurance", kind: "dated" },
  { key: "tires", label: "Tyres (wear, damage)", kind: "boolean" },
  { key: "firstAidKit", label: "First-aid kit", kind: "boolean" },
  { key: "fireExtinguisher", label: "Fire extinguisher", kind: "boolean" },
  { key: "bodywork", label: "Bodywork (cracks, damage)", kind: "boolean" },
];

const DAY_MS = 86400000;

function msOf(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d).getTime();
}

/** Whole days from `today` to `iso`; negative when already past. */
export function daysUntil(iso, now = new Date()) {
  const target = msOf(iso);
  if (target === null) return null;
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((target - today) / DAY_MS);
}

/**
 * Normalise whatever the admin submitted into a complete checklist.
 * Missing booleans default to false (never assume a safety item is present),
 * missing dates default to null.
 */
export function normalizeItems(items = {}) {
  return {
    controleTechnique: {
      valid: Boolean(items.controleTechnique?.valid),
      expiryDate: items.controleTechnique?.expiryDate || null,
    },
    documents: {
      valid: Boolean(items.documents?.valid),
      expiryDate: items.documents?.expiryDate || null,
    },
    tires: { ok: Boolean(items.tires?.ok), note: String(items.tires?.note || "").slice(0, 300) },
    firstAidKit: { present: Boolean(items.firstAidKit?.present) },
    fireExtinguisher: { present: Boolean(items.fireExtinguisher?.present) },
    bodywork: { ok: Boolean(items.bodywork?.ok), note: String(items.bodywork?.note || "").slice(0, 300) },
  };
}

/** One row per checklist item: did it pass, and if not, why. */
export function evaluateItems(items, now = new Date()) {
  const normalized = normalizeItems(items);
  const rows = [];

  for (const meta of INSPECTION_ITEMS) {
    const item = normalized[meta.key];

    if (meta.kind === "dated") {
      const expiryDays = daysUntil(item.expiryDate, now);
      const expired = expiryDays !== null && expiryDays < 0;
      const missing = !item.expiryDate;
      const ok = item.valid && !expired && !missing;
      rows.push({
        key: meta.key,
        label: meta.label,
        ok,
        reason: expired
          ? "Expired"
          : missing
            ? "No expiry date on file"
            : !item.valid
              ? "Marked invalid"
              : "Valid",
        expiryDate: item.expiryDate,
        daysUntilExpiry: expiryDays,
        expiringSoon:
          ok && expiryDays !== null && expiryDays <= EXPIRY_WARNING_DAYS,
      });
      continue;
    }

    const ok = meta.key === "tires" || meta.key === "bodywork"
      ? item.ok
      : item.present;
    rows.push({
      key: meta.key,
      label: meta.label,
      ok,
      reason: ok ? "OK" : "Failed",
      note: item.note || "",
    });
  }

  return rows;
}

/** Equal-weighted score, 0–100, rounded to a whole number. */
export function computeInspectionScore(items, now = new Date()) {
  const rows = evaluateItems(items, now);
  const passed = rows.filter((row) => row.ok).length;
  return Math.round((passed / rows.length) * 100);
}

/**
 * Full summary used by the API/UI.
 *
 * `eligible` is the dispatch gate:
 *   - no inspection on file            → blocked (must inspect first)
 *   - below `passThreshold`            → blocked
 *   - an expired dated item            → blocked regardless of the score
 */
export function summarizeInspection(inspection, { now = new Date(), passThreshold = DEFAULT_PASS_THRESHOLD } = {}) {
  if (!inspection) {
    return {
      id: null,
      vehicleId: null,
      score: null,
      passThreshold,
      passed: false,
      eligible: false,
      status: "missing",
      reason: "No inspection on file — inspect the vehicle before dispatching it",
      checks: [],
      expiredItems: [],
      expiringSoon: [],
      inspectedAt: null,
    };
  }

  const threshold = Number(inspection.passThreshold ?? passThreshold);
  const checks = evaluateItems(inspection.items, now);
  const expiredItems = checks.filter(
    (row) => row.expiryDate && row.daysUntilExpiry !== null && row.daysUntilExpiry < 0
  );
  const expiringSoon = checks.filter((row) => row.expiringSoon);
  const passed = inspection.score >= threshold && expiredItems.length === 0;

  return {
    id: inspection.id,
    vehicleId: inspection.vehicleId,
    inspectedAt: inspection.inspectedAt,
    inspectedBy: inspection.inspectedBy || null,
    score: inspection.score,
    passThreshold: threshold,
    passed,
    eligible: passed,
    status: passed ? "passed" : "failed",
    reason: passed
      ? expiringSoon.length
        ? `Passed — ${expiringSoon.map((r) => r.label).join(", ")} expire${expiringSoon.length === 1 ? "s" : ""} soon`
        : "Passed"
      : expiredItems.length
        ? `Blocked — ${expiredItems.map((r) => r.label).join(", ")} expired`
        : `Blocked — score ${inspection.score}/100 is below the ${threshold} threshold`,
    checks,
    expiredItems: expiredItems.map((row) => row.key),
    expiringSoon: expiringSoon.map((row) => row.key),
    note: inspection.note || "",
  };
}

/** Most recent inspection for a vehicle, or null. */
export function latestInspection(inspections, vehicleId) {
  return (inspections || [])
    .filter((inspection) => inspection.vehicleId === vehicleId)
    .sort((a, b) => String(b.inspectedAt).localeCompare(String(a.inspectedAt)))[0] ?? null;
}

/**
 * Dispatch state for a vehicle. Used by `driverViews` so the planning engine
 * never assigns a driver whose vehicle failed its safety inspection.
 */
export function vehicleInspectionState(data, vehicleId, now = new Date()) {
  const inspection = latestInspection(data.inspections, vehicleId);
  return summarizeInspection(inspection, { now });
}

/**
 * Rough driving distance for a plan assignment: depot → stops → depot.
 * Used to scale the severity of a 9-hour-rest violation on a long day,
 * rather than inventing a separate rule.
 */
export function routeDistanceKm(assignment) {
  const stops = assignment?.stops || [];
  let total = 0;
  let cursor = DEPOT;
  for (const stop of stops) {
    if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) continue;
    const next = { lat: stop.lat, lng: stop.lng };
    total += haversineKm(cursor, next);
    cursor = next;
  }
  if (stops.length) total += haversineKm(cursor, DEPOT);
  return Math.round(total);
}
