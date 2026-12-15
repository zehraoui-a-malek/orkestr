/**
 * ============================================================================
 *  Orkestr — live hub
 * ============================================================================
 *
 *  One server-side loop that owns three things:
 *
 *    1. a SIMULATED clock (demo speed-up, so a full day plays out in minutes),
 *    2. the route geometry cache (OSRM, with a straight-line fallback),
 *    3. the SSE fan-out to admin/dispatcher browsers.
 *
 *  It also writes the driver status log automatically while the simulation
 *  runs, so the "4-hour continuous driving" rule has real entries to read
 *  without anyone touching a toggle during the pitch. Those writes deliberately
 *  do NOT bump `dataVersion`: a status entry does not invalidate the plan.
 *
 *  Everything in here is demo infrastructure. The rules it feeds live in
 *  complianceMonitor.js and are pure; this file is the clock around them.
 */

import { read, update } from "../store.js";
import { todayISO } from "../lib/dates.js";
import { DEPOT, fetchRouteGeometry } from "../lib/geo.js";
import {
  buildTimeline,
  prepareGeometry,
  simulateDay,
  formatMinutes,
  ROUTE_START_MINUTES,
} from "./positionSimulator.js";
import {
  evaluateDriver,
  atTime,
  activeScriptedState,
  scriptedStatusEntries,
  evaluateScriptedAlerts,
} from "./complianceMonitor.js";
import { decorateIssue } from "./issueService.js";

/** How often the server pushes a snapshot. */
const TICK_MS = 1000;
/** The demo day loops at 22:00, so a pitch never ends staring at a dead map. */
const WRAP_MINUTES = 22 * 60;
/**
 * Simulated minutes per real second, unless the admin changes it.
 * 6 → a 14-hour demo day (08:00–22:00) plays out in about 2.3 real minutes,
 * which is the "watchable during a pitch" window. The admin control can speed
 * it up or slow it down live.
 */
export const DEFAULT_TIME_SCALE = 6;

const clients = new Set();
const geometryCache = new Map();
const geometryPending = new Set();
const lastAutoStatus = new Map();
/** Drivers who toggled their own status today: the simulator must not override them. */
const manualDrivers = new Set();

let timer = null;
let clock = { date: null, minutes: ROUTE_START_MINUTES };
let latest = null;
let loops = 0;

/* ========================================================================== */
/*  Geometry                                                                   */
/* ========================================================================== */

function geometryKey(driverId, date, timeline) {
  const shape = timeline.points
    .map((p) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`)
    .join(";");
  return `${driverId}|${date}|${shape}`;
}

/** Warm the cache for one route. Never awaited by the tick. */
function ensureGeometry(driverId, date, timeline) {
  const key = geometryKey(driverId, date, timeline);
  if (geometryCache.has(key) || geometryPending.has(key)) return;

  geometryPending.add(key);
  fetchRouteGeometry([DEPOT, ...timeline.points.slice(1)])
    .then((route) => {
      geometryCache.set(key, {
        key,
        prepared: prepareGeometry(route.geometry),
        geometry: route.geometry,
        legDistancesKm: route.legDistancesKm,
        source: route.source,
      });
    })
    .catch(() => {
      // fetchRouteGeometry already falls back; this is belt and braces.
    })
    .finally(() => geometryPending.delete(key));
}

function cachedGeometry(driverId, date, timeline) {
  return geometryCache.get(geometryKey(driverId, date, timeline)) || null;
}

/* ========================================================================== */
/*  Status log (written by the simulation)                                     */
/* ========================================================================== */

/**
 * Remember that a driver set their own status, so the simulator leaves them
 * alone for the rest of the (simulated) day. Called by the driver route.
 */
export function noteManualStatus(driverId) {
  manualDrivers.add(driverId);
}

/** Rebuild the "manual today" set after a server restart. */
function detectManualDrivers(data, date) {
  for (const [driverId, entries] of Object.entries(data.statusLogs || {})) {
    const todayEntries = (entries || []).filter(
      (entry) => String(entry.timestamp || "").slice(0, 10) === date
    );
    if (todayEntries.some((entry) => entry.source === "driver")) {
      manualDrivers.add(driverId);
    }
  }
}

/**
 * Derive the status a driver would be in at this point of the plan and append
 * an entry when it changes. One entry per transition, not one per tick.
 */
function collectStatusTransitions(positions) {
  const transitions = [];
  for (const position of positions) {
    if (manualDrivers.has(position.driverId)) continue;
    // A scripted status is the source of truth for that driver's window; the
    // simulator must not append a competing transition.
    if (position.scripted?.status) continue;

    const derived = position.moving
      ? "driving"
      : position.atStop || position.atDepot
        ? "stopped"
        : "idle";
    if (derived === "idle") continue;
    if (lastAutoStatus.get(position.driverId) === derived) continue;

    lastAutoStatus.set(position.driverId, derived);
    transitions.push({ driverId: position.driverId, status: derived });
  }
  return transitions;
}

async function persistTransitions(transitions, date, minutes) {
  if (!transitions.length) return;
  const timestamp = atTime(date, minutes).toISOString();

  await update((data) => {
    data.statusLogs = data.statusLogs || {};
    for (const { driverId, status } of transitions) {
      data.statusLogs[driverId] = data.statusLogs[driverId] || [];
      const log = data.statusLogs[driverId];
      // Guard against a duplicate at the same simulated minute (double tick).
      if (log.length && log[log.length - 1].timestamp === timestamp) continue;
      log.push({ status, timestamp, source: "simulator" });
      // Keep the log bounded — it is a demo, not an audit archive.
      if (log.length > 200) log.splice(0, log.length - 200);
    }
  });
}

/* ========================================================================== */
/*  Alerts                                                                     */
/* ========================================================================== */

/**
 * Persist live compliance alerts, once per (driver, rule, day). The feed is
 * a notification list, not a log of every second the rule was true.
 */
async function persistLiveAlerts(evaluations, date, scriptedAlerts = []) {
  const fresh = [];
  for (const alert of scriptedAlerts) {
    fresh.push({ ...alert, date: alert.date ?? date });
  }
  for (const evaluation of evaluations) {
    for (const alert of evaluation.alerts || []) {
      // Keep the alert's own date (the day the violation began) when it has
      // one; only fall back to the simulated day. Without this, an alert that
      // started yesterday would be re-raised today as a second entry.
      fresh.push({
        ...alert,
        driverId: evaluation.driverId,
        driverName: evaluation.driverName,
        date: alert.date ?? date,
      });
    }
  }
  if (!fresh.length) return;

  await update((data) => {
    data.alerts = data.alerts || [];
    for (const alert of fresh) {
      // Dedupe on the violation identity, ignoring `resolved`: resolving an
      // alert acknowledges that violation, it does not arm the same violation
      // to be raised again on the next tick.
      const exists = data.alerts.some(
        (a) =>
          a.driverId === alert.driverId &&
          a.rule === alert.rule &&
          (a.date || "") === (alert.date || "")
      );
      if (exists) continue;
      data.alerts.push({
        id: `alr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        driverId: alert.driverId,
        driverName: alert.driverName,
        rule: alert.rule,
        severity: alert.severity,
        title: alert.title,
        message: alert.message,
        date: alert.date,
        source: "live",
        createdAt: new Date().toISOString(),
        resolved: false,
        resolvedAt: null,
      });
    }
  });
}

/* ========================================================================== */
/*  SSE                                                                        */
/* ========================================================================== */

export function subscribe(res) {
  clients.add(res);
  if (latest) send(res, latest);
  return () => clients.delete(res);
}

function send(res, payload) {
  try {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  } catch {
    clients.delete(res);
  }
}

function broadcast(payload) {
  for (const res of clients) send(res, payload);
}

export function getLatest() {
  return latest;
}

export function clientCount() {
  return clients.size;
}

/* ========================================================================== */
/*  The tick                                                                   */
/* ========================================================================== */

async function tick() {
  try {
    const data = await read();
    const config = { timeScale: DEFAULT_TIME_SCALE, running: true, ...(data.liveConfig || {}) };
    const today = todayISO();

    if (clock.date !== today) {
      clock = { date: today, minutes: ROUTE_START_MINUTES };
      lastAutoStatus.clear();
      manualDrivers.clear();
      detectManualDrivers(data, today);
      loops = 0;
    }

    if (config.running) {
      clock.minutes += (TICK_MS / 1000) * Number(config.timeScale || 0);
      if (clock.minutes > WRAP_MINUTES) {
        clock.minutes = ROUTE_START_MINUTES;
        lastAutoStatus.clear();
        loops += 1;
      }
    }

    const date = clock.date;
    const day = data.plan?.days?.find((d) => d.date === date) || null;

    /* ---- geometry: warm the cache for today's routes ---- */
    if (day) {
      for (const assignment of day.assignments) {
        const timeline = buildTimeline(assignment, date);
        ensureGeometry(assignment.driverId, date, timeline);
      }
    }

    /* ---- compliance: evaluate every driver from their status log ---- */
    // Scripted demo events are folded into the log as normal entries, so the
    // same pure rules decide what happens. Nothing here bypasses the monitor.
    const scriptedEvents = data.scriptedEvents || [];
    const scriptedByDriver = {};
    for (const driver of data.drivers) {
      scriptedByDriver[driver.id] = activeScriptedState(scriptedEvents, driver.id, clock.minutes);
    }

    const evaluations = data.drivers.map((driver) => {
      const entries = [
        ...(data.statusLogs?.[driver.id] || []),
        ...scriptedStatusEntries(scriptedEvents, driver.id, date, clock.minutes),
      ];
      return evaluateDriver(driver, entries, atTime(date, clock.minutes));
    });
    const statusByDriver = Object.fromEntries(evaluations.map((e) => [e.driverId, e]));

    /* ---- positions ---- */
    const geometries = new Map();
    if (day) {
      for (const assignment of day.assignments) {
        const timeline = buildTimeline(assignment, date);
        const cached = cachedGeometry(assignment.driverId, date, timeline);
        if (cached) geometries.set(assignment.driverId, cached);
      }
    }

    const positions = simulateDay({
      plan: data.plan,
      date,
      minutes: clock.minutes,
      geometries,
      statusByDriver,
      scriptedByDriver,
    });

    /* ---- scripted demo alerts (clearly labelled in the payload) ---- */
    const scriptedAlerts = evaluateScriptedAlerts({
      events: scriptedEvents,
      drivers: data.drivers,
      date,
      minutes: clock.minutes,
    });

    /* ---- write what the simulation implies ---- */
    const transitions = collectStatusTransitions(positions);
    await persistTransitions(transitions, date, clock.minutes);
    await persistLiveAlerts(evaluations, date, scriptedAlerts);

    /* ---- snapshot ---- */
    const routes = [];
    if (day) {
      for (const assignment of day.assignments) {
        const timeline = buildTimeline(assignment, date);
        const cached = cachedGeometry(assignment.driverId, date, timeline);
        routes.push({
          driverId: assignment.driverId,
          driverName: assignment.driverName,
          source: cached?.source ?? "pending",
          geometry:
            cached?.geometry ??
            timeline.points.map((p) => [p.lat, p.lng]),
        });
      }
    }

    const unresolvedAlerts = (data.alerts || []).filter((a) => !a.resolved);
    const openIssues = (data.issues || [])
      .filter((i) => i.status !== "resolved")
      .map((issue) => decorateIssue(data, issue));

    latest = {
      type: "snapshot",
      serverTime: new Date().toISOString(),
      simulation: {
        date,
        minutes: clock.minutes,
        clock: formatMinutes(clock.minutes),
        timeScale: Number(config.timeScale),
        running: Boolean(config.running),
        simulated: true,
        scriptedEvents: scriptedEvents.length,
        loops,
      },
      positions,
      drivers: evaluations,
      routes,
      alerts: unresolvedAlerts,
      issues: openIssues,
      stats: {
        activeDrivers: positions.length,
        moving: positions.filter((p) => p.moving).length,
        alertCount: unresolvedAlerts.length,
        openIssues: openIssues.length,
        clients: clients.size,
      },
    };

    broadcast(latest);
  } catch (error) {
    console.error("[live hub]", error.message);
  }
}

/* ========================================================================== */
/*  Lifecycle                                                                  */
/* ========================================================================== */

export function startLiveHub() {
  if (timer) return;
  timer = setInterval(tick, TICK_MS);
  if (typeof timer.unref === "function") timer.unref();
  tick();
}

export function stopLiveHub() {
  if (!timer) return;
  clearInterval(timer);
  timer = null;
}

/** Change the demo speed without marking the plan stale. */
export async function setLiveConfig(patch) {
  return update((data) => {
    data.liveConfig = {
      timeScale: DEFAULT_TIME_SCALE,
      running: true,
      ...(data.liveConfig || {}),
    };
    if (patch.timeScale !== undefined) {
      const value = Number(patch.timeScale);
      if (Number.isFinite(value)) {
        data.liveConfig.timeScale = Math.min(3600, Math.max(0, value));
      }
    }
    if (patch.running !== undefined) data.liveConfig.running = Boolean(patch.running);
    return data.liveConfig;
  });
}
