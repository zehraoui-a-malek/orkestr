/** Small formatting helpers shared by every page. */

export const HOME_BY_ROLE = {
  admin: "/admin",
  dispatcher: "/dispatcher",
  driver: "/driver",
};

/** "Mon 30 Nov" */
export function prettyDate(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

/** "30 Nov" */
export function shortDate(iso) {
  if (!iso) return "";
  const [y, m, d] = String(iso).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

export function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso, n) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + n);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function daysUntil(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const target = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target - today) / 86400000);
}

export const kg = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} kg`;
export const pct = (n) => `${Math.round((Number(n) || 0) * 100)}%`;

export function hoursLabel(minutes) {
  const total = Math.round(Number(minutes) || 0);
  const h = Math.floor(total / 60);
  const m = total % 60;
  return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
}

/** "14:32:07" for the "plan generated at" line. */
export function clockTime(isoString) {
  if (!isoString) return "";
  return new Date(isoString).toLocaleTimeString("en-GB", { hour12: false });
}

export function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0] || "")
    .slice(0, 2)
    .join("")
    .toUpperCase();
}
