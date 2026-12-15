/**
 * Small date helpers.
 *
 * Everything in Orkestr is day-granular, so we work with plain "YYYY-MM-DD"
 * strings instead of Date objects. This avoids every timezone bug that comes
 * with mixing local dates and UTC ISO strings.
 */

/** Format a Date as a local "YYYY-MM-DD" string (never shifts the day). */
export function toISODate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Parse "YYYY-MM-DD" into a local Date at midnight. */
export function parseISODate(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function todayISO() {
  return toISODate(new Date());
}

/** Add n days to an ISO date (n may be negative). */
export function addDays(iso, n) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + n);
  return toISODate(d);
}

/** Whole days from a to b (b - a). */
export function daysBetween(a, b) {
  return Math.round((parseISODate(b) - parseISODate(a)) / 86400000);
}

/** Inclusive list of ISO dates from start to end. */
export function eachDay(start, end) {
  const out = [];
  const total = daysBetween(start, end);
  for (let i = 0; i <= total; i++) out.push(addDays(start, i));
  return out;
}

/** "Mon 30 Nov" style label, for the UI and for stored plan snapshots. */
export function prettyDate(iso) {
  return parseISODate(iso).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}
