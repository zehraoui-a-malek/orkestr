/**
 * ============================================================================
 *  Orkestr — compliance monitor
 * ============================================================================
 *
 *  Pure functions, no database, no clock of its own: `now` is always a
 *  parameter. Like the planning engine, this is written to be read out loud.
 *
 *  It answers one question — "is this driver legal to keep driving?" — from
 *  two very different kinds of input, and it keeps them apart on purpose:
 *
 *   (A) SCHEDULE DATA (no timestamps needed)
 *       The 9-hour pre-shift rest rule is computable from the plan itself: we
 *       know when yesterday's route ended and when today's starts. It is
 *       checked when the plan is generated, so the admin sees the problem the
 *       evening before, not when the truck is already moving.
 *
 *   (B) A TIMESTAMPED STATUS LOG (driver-reported, not inferred)
 *       "4 hours of continuous driving" and "driving at night" cannot be
 *       derived from a plan, and we refuse to infer them from a simulated
 *       speed. They come from a `DrivingStatus` log the driver writes (and
 *       which the demo simulator writes for them, so the feature is demoable
 *       without a human touching a toggle during the pitch).
 *
 *  ---------------------------------------------------------------------------
 *  AN HONEST NOTE ON THE PRE-SHIFT RULE
 *  ---------------------------------------------------------------------------
 *  In the current model every route starts at 08:00 and the legal day is at
 *  most 12 hours, so a plan-only 9-hour-rest violation is arithmetically
 *  impossible (the gap is always >= 12 h). It only fires in reality when a
 *  driver finishes late — e.g. drives back to the depot at 23:30. We therefore
 *  take the LATER of (planned route end, last logged activity) as the end of
 *  the previous duty. That is the honest reading of the rule: the plan does
 *  not know about the drive home.
 */

import { addDays, parseISODate, toISODate } from "../lib/dates.js";
import { routeDistanceKm } from "./inspectionService.js";
import { APPROVED_ROUTES } from "../lib/demoEvents.js";

/* ========================================================================== */
/*  Rules                                                                      */
/* ========================================================================== */

export const RULES = {
  PRE_SHIFT_REST: {
    id: "pre_shift_rest",
    label: "9-hour pre-shift rest",
    severity: "high",
    hours: 9,
  },
  CONTINUOUS_DRIVING: {
    id: "continuous_driving",
    label: "4-hour continuous driving",
    severity: "high",
    /** Minutes of unbroken driving allowed before a qualifying rest. */
    minutes: 4 * 60,
    /** A rest only resets the counter if it lasts at least this long. */
    restMinutes: 30,
  },
  NIGHT_DRIVING: {
    id: "night_driving",
    label: "Night driving (20:00–05:00)",
    severity: "critical",
    /** Minutes after midnight, inclusive start. */
    startMinutes: 20 * 60,
    /** Minutes after midnight, exclusive end. */
    endMinutes: 5 * 60,
  },
  /**
   * Softer warning before the hard cutoff. Distinct from NIGHT_DRIVING: this
   * tells the driver to look for a safe place now, instead of recording a
   * violation after 20:00.
   */
  END_OF_DAY_REMINDER: {
    id: "end_of_day_reminder",
    label: "End-of-day stop reminder",
    severity: "medium",
    remindMinutes: 19 * 60 + 45,
    cutoffMinutes: 20 * 60,
  },
  /** Scripted demo signals — see lib/demoEvents.js. Not computed from GPS. */
  OFF_ROUTE: {
    id: "off_route",
    label: "Approved-route deviation",
    severity: "high",
  },
  SPEEDING: {
    id: "speeding",
    label: "Speed limit exceeded",
    severity: "high",
    limitKmh: 80,
  },
};

/** A pre-shift-rest violation on a long day is escalated, not re-ruled. */
export const LONG_DISTANCE_KM = 400;

export const DRIVING_STATUSES = ["driving", "resting", "stopped"];

/* ========================================================================== */
/*  Small helpers                                                              */
/* ========================================================================== */

const minutesIntoDay = (date) => date.getHours() * 60 + date.getMinutes();

/** Is this instant inside the 20:00–05:00 window? (crosses midnight) */
export function isNightTime(date) {
  const m = minutesIntoDay(date);
  const { startMinutes, endMinutes } = RULES.NIGHT_DRIVING;
  return m >= startMinutes || m < endMinutes;
}

/** Local timestamp for "day D at H:MM". */
export function atTime(isoDate, minutes) {
  const date = parseISODate(isoDate);
  date.setHours(0, 0, 0, 0);
  return new Date(date.getTime() + minutes * 60000);
}

const toMillis = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  const ms = date.getTime();
  return Number.isNaN(ms) ? null : ms;
};

/** Normalise, validate and sort a log. Anything malformed is dropped. */
export function normalizeLog(entries) {
  return (entries || [])
    .map((entry) => ({
      status: entry?.status,
      at: toMillis(entry?.timestamp ?? entry?.at),
    }))
    .filter((entry) => DRIVING_STATUSES.includes(entry.status) && entry.at !== null)
    .sort((a, b) => a.at - b.at);
}

/* ========================================================================== */
/*  (B) Status log analysis                                                    */
/* ========================================================================== */

/**
 * Turn a status log into the facts the rules need.
 *
 * "Continuous driving" is the length of the current unbroken driving streak,
 * where a streak is only broken by a `resting` entry that lasts at least
 * `RULES.CONTINUOUS_DRIVING.restMinutes`. Loading, paperwork and a five-minute
 * coffee do not reset a driving counter in real transport law, and they do not
 * reset it here either.
 *
 * @param {Array<{status: string, timestamp: string|Date}>} entries
 * @param {Date} now
 */
export function analyzeDrivingLog(entries, now = new Date()) {
  const log = normalizeLog(entries);
  const nowMs = now.getTime();

  let streakStart = null;        // ms at which the current streak began
  let streakDrivingMs = 0;       // driving time inside the current streak
  let longestStreakMinutes = 0;
  let nightEntryAt = null;

  for (let i = 0; i < log.length; i++) {
    const entry = log[i];
    const next = log[i + 1] || null;

    if (entry.status === "driving") {
      if (streakStart === null) streakStart = entry.at;
      // Driving only counts while the status is "driving". A service stop
      // pauses the counter — it does not add to it, and it does not reset it.
      const end = next ? next.at : nowMs;
      streakDrivingMs += Math.max(0, end - entry.at);
      if (nightEntryAt === null && isNightTime(new Date(entry.at))) {
        nightEntryAt = entry.at;
      }
      continue;
    }

    // Any non-driving state that lasts at least `restMinutes` is a qualifying
    // rest. The log is state-based, so the gap to the next entry (or to `now`
    // for the latest entry) is exactly how long the driver spent not driving.
    // Counting "stopped" alongside "resting" matters overnight: a driver who
    // ends the day "stopped" at 23:30 and starts again at 08:00 has clearly
    // rested, even if they never pressed the "resting" toggle. A five-minute
    // loading stop still does not reset the counter.
    const restMinutes = next
      ? (next.at - entry.at) / 60000
      : (nowMs - entry.at) / 60000;
    const qualifies = restMinutes >= RULES.CONTINUOUS_DRIVING.restMinutes;

    if (qualifies) {
      if (streakStart !== null) {
        longestStreakMinutes = Math.max(longestStreakMinutes, streakDrivingMs / 60000);
      }
      streakStart = null;
      streakDrivingMs = 0;
    }
  }

  const last = log[log.length - 1] || null;
  const isCurrentlyDriving = last?.status === "driving";

  // A streak is "open" when it has not been closed by a qualifying rest.
  // It keeps running while the driver alternates driving/stopped, which is
  // exactly the behaviour the 4-hour rule is meant to catch.
  let continuousMinutes = 0;
  if (streakStart !== null) {
    continuousMinutes = Math.min(streakDrivingMs / 60000, 24 * 60);
    longestStreakMinutes = Math.max(longestStreakMinutes, continuousMinutes);
  }

  const allowed = RULES.CONTINUOUS_DRIVING.minutes;

  return {
    currentStatus: last?.status ?? "idle",
    statusSince: last ? new Date(last.at).toISOString() : null,
    lastEntryAt: last ? new Date(last.at).toISOString() : null,
    isCurrentlyDriving,
    continuousMinutes: Math.round(continuousMinutes),
    longestStreakMinutes: Math.round(longestStreakMinutes),
    streakStartedAt: streakStart !== null ? new Date(streakStart).toISOString() : null,
    minutesUntilBreak: Math.max(0, Math.round(allowed - continuousMinutes)),
    // "If the current pattern continues, the break becomes mandatory at ..."
    breakDueAt:
      streakStart !== null
        ? new Date(nowMs + Math.max(0, allowed - continuousMinutes) * 60000).toISOString()
        : null,
    nightDriving: nightEntryAt !== null,
    nightDrivingSince: nightEntryAt !== null ? new Date(nightEntryAt).toISOString() : null,
    /** True when the *current* streak already exceeds the limit. */
    overContinuousLimit: continuousMinutes > allowed,
  };
}

/**
 * Everything the UI needs to paint one driver: a status colour, a countdown,
 * and the alerts currently active for them.
 *
 * Status is one of: driving | resting | stopped | idle | alert.
 */
export function evaluateDriver(driver, entries, now = new Date()) {
  const analysis = analyzeDrivingLog(entries, now);
  const alerts = [];

  if (analysis.overContinuousLimit) {
    alerts.push({
      rule: RULES.CONTINUOUS_DRIVING.id,
      severity: RULES.CONTINUOUS_DRIVING.severity,
      title: "Continuous driving limit exceeded",
      // The alert belongs to the day the streak started, not to the moment we
      // noticed it. That is what lets us deduplicate it across ticks.
      date: analysis.streakStartedAt ? analysis.streakStartedAt.slice(0, 10) : null,
      message: `${driver.name} has been driving for ${Math.round(
        analysis.continuousMinutes / 60
      )}h without a ${RULES.CONTINUOUS_DRIVING.restMinutes}-minute rest. A break is legally required now.`,
    });
  }

  if (analysis.isCurrentlyDriving && isNightTime(now)) {
    alerts.push({
      rule: RULES.NIGHT_DRIVING.id,
      severity: RULES.NIGHT_DRIVING.severity,
      title: "Night driving",
      date: analysis.nightDrivingSince ? analysis.nightDrivingSince.slice(0, 10) : null,
      message: `${driver.name} is driving inside the 20:00–05:00 window. Stop and rest until 05:00.`,
    });
  }

  // Soft warning in the quarter-hour before the hard cutoff. It is deliberately
  // separate from NIGHT_DRIVING so a driver who stops in time has a reminder,
  // not a violation on their record.
  const minutesNow = minutesIntoDay(now);
  if (
    analysis.isCurrentlyDriving &&
    minutesNow >= RULES.END_OF_DAY_REMINDER.remindMinutes &&
    minutesNow < RULES.END_OF_DAY_REMINDER.cutoffMinutes
  ) {
    alerts.push({
      rule: RULES.END_OF_DAY_REMINDER.id,
      severity: RULES.END_OF_DAY_REMINDER.severity,
      title: "End of driving day approaching",
      date: toISODate(now),
      message: `${driver.name} is still driving at ${formatMinutes(minutesNow)}. The legal night-driving cutoff is 20:00 — find a safe place to stop now.`,
      minutesLeft: RULES.END_OF_DAY_REMINDER.cutoffMinutes - minutesNow,
    });
  }

  const status = alerts.length
    ? "alert"
    : analysis.isCurrentlyDriving
      ? "driving"
      : analysis.currentStatus === "resting"
        ? "resting"
        : analysis.currentStatus === "stopped"
          ? "stopped"
          : "idle";

  return {
    driverId: driver.id,
    driverName: driver.name,
    status,
    ...analysis,
    alerts,
  };
}

/* ========================================================================== */
/*  (A) Schedule-based rule: 9-hour pre-shift rest                             */
/* ========================================================================== */

/**
 * Check the rest between two consecutive duty days.
 *
 * @param {object} plan            A generated plan (uses `days[].assignments[]`).
 * @param {Array}  drivers         Driver records.
 * @param {object} [options]
 * @param {Object<string,string>} [options.lastActivityByDriver]
 *        Latest logged activity per driver (ISO timestamp). Optional; used to
 *        catch the drive home after the last planned delivery.
 * @returns {Array} alert drafts (no ids — the caller persists them)
 */
export function checkPreShiftRest(plan, drivers, { lastActivityByDriver = {} } = {}) {
  const alerts = [];
  if (!plan?.days?.length) return alerts;

  const driversById = new Map(drivers.map((d) => [d.id, d]));

  for (const day of plan.days) {
    for (const assignment of day.assignments) {
      const driver = driversById.get(assignment.driverId);
      if (!driver) continue;

      // End of the previous duty: the plan for yesterday if there is one,
      // otherwise the driver's last logged activity.
      const previousDate = addDays(day.date, -1);
      const previousDay = plan.days.find((d) => d.date === previousDate);
      const previousAssignment = previousDay?.assignments?.find(
        (a) => a.driverId === driver.id
      );

      let previousEnd = null;
      if (previousAssignment) {
        previousEnd = atTime(
          previousDate,
          (previousAssignment.routeStartMinutes ?? 480) + previousAssignment.totalMinutes
        ).getTime();
      }

      const start = atTime(
        day.date,
        assignment.routeStartMinutes ?? 480
      ).getTime();

      // Only activity *before* this shift's start can shorten the rest gap.
      // The live simulator writes entries during the day; comparing today's
      // own driving against today's start would invent a violation.
      const loggedEnd = toMillis(lastActivityByDriver[driver.id]);
      if (loggedEnd !== null && loggedEnd < start) {
        previousEnd = previousEnd === null ? loggedEnd : Math.max(previousEnd, loggedEnd);
      }

      // Nothing known about the previous duty → nothing to compare against.
      if (previousEnd === null) continue;

      const gapHours = (start - previousEnd) / 3600000;

      if (gapHours < RULES.PRE_SHIFT_REST.hours) {
        // Same rule, scaled urgency: a long day makes the missing rest worse,
        // because the driver is about to spend more hours behind the wheel.
        const distanceKm = routeDistanceKm(assignment);
        const longDistance = distanceKm >= LONG_DISTANCE_KM;

        alerts.push({
          driverId: driver.id,
          driverName: driver.name,
          rule: RULES.PRE_SHIFT_REST.id,
          severity: longDistance ? "critical" : RULES.PRE_SHIFT_REST.severity,
          title: longDistance
            ? "Insufficient rest before a long-distance day"
            : "Insufficient pre-shift rest",
          message: `${driver.name} starts at ${formatMinutes(
            assignment.routeStartMinutes ?? 480
          )} on ${day.date} but their previous duty ended at ${formatDateTime(
            previousEnd
          )} — only ${Math.max(0, gapHours).toFixed(1)}h rest instead of the required 9h.${
            longDistance
              ? ` The upcoming route is about ${distanceKm} km, so the risk is escalated.`
              : distanceKm > 0
                ? ` The upcoming route is about ${distanceKm} km.`
                : ""
          }`,
          date: day.date,
          gapHours: Math.max(0, gapHours),
          distanceKm,
          longDistance,
        });
      }
    }
  }

  return alerts;
}

/* ========================================================================== */
/*  Aggregation                                                                */
/* ========================================================================== */

/**
 * All compliance alerts for the current state, ready to be persisted.
 * Pre-shift alerts come from the plan; the rest come from status logs.
 */
export function collectAlerts({ plan, drivers, statusLogs = {}, now = new Date() }) {
  const lastActivityByDriver = {};
  for (const driver of drivers) {
    const log = normalizeLog(statusLogs[driver.id]);
    if (log.length) lastActivityByDriver[driver.id] = new Date(log[log.length - 1].at).toISOString();
  }

  const scheduled = checkPreShiftRest(plan, drivers, { lastActivityByDriver });

  const live = [];
  for (const driver of drivers) {
    const evaluation = evaluateDriver(driver, statusLogs[driver.id], now);
    for (const alert of evaluation.alerts) {
      live.push({ driverId: driver.id, driverName: driver.name, ...alert });
    }
  }

  return { scheduled, live };
}

/* ========================================================================== */
/*  Scripted demo signals                                                      */
/* ========================================================================== */

/**
 * The status events that apply up to `minutes`, as log entries the normal
 * rules can read. This is how a scripted "still driving at 19:45" becomes a
 * genuine input to `evaluateDriver` instead of a special case inside it.
 */
export function scriptedStatusEntries(events, driverId, date, minutes) {
  return (events || [])
    .filter(
      (event) =>
        event.type === "status" &&
        event.driverId === driverId &&
        event.atMinutes <= minutes
    )
    .sort((a, b) => a.atMinutes - b.atMinutes)
    .map((event) => ({
      status: event.status,
      timestamp: atTime(date, event.atMinutes).toISOString(),
      source: "scripted",
    }));
}

/** The scripted signals active at this simulated minute (for the map/UI). */
export function activeScriptedState(events, driverId, minutes) {
  const active = (events || []).filter(
    (event) =>
      event.driverId === driverId &&
      event.atMinutes <= minutes &&
      (event.untilMinutes === undefined || event.untilMinutes > minutes)
  );

  const statusEvent = [...active].reverse().find((event) => event.type === "status") || null;
  const offRoute = active.find((event) => event.type === "off_route") || null;
  const speeding = active.find((event) => event.type === "speeding") || null;

  return {
    status: statusEvent?.status ?? null,
    offRoute: offRoute
      ? {
          eventId: offRoute.id,
          approvedRoute:
            APPROVED_ROUTES.find((route) => route.id === offRoute.approvedRouteId)?.name ||
            "Approved route",
          deviationKm: offRoute.deviationKm ?? null,
          untilMinutes: offRoute.untilMinutes ?? null,
          scripted: true,
        }
      : null,
    speeding: speeding
      ? {
          eventId: speeding.id,
          speedKmh: speeding.speedKmh,
          limitKmh: speeding.limitKmh ?? RULES.SPEEDING.limitKmh,
          road: speeding.road || null,
          untilMinutes: speeding.untilMinutes ?? null,
          scripted: true,
        }
      : null,
  };
}

/**
 * Alerts for active off-route/speeding events.
 *
 * This is the one place in the compliance engine that reads scripted demo
 * data. It is deliberately small and labelled `scripted: true` in every alert,
 * so it can never be mistaken for a computed violation.
 */
export function evaluateScriptedAlerts({ events = [], drivers = [], date, minutes }) {
  const alerts = [];
  const byId = new Map(drivers.map((driver) => [driver.id, driver]));

  for (const driver of drivers) {
    const state = activeScriptedState(events, driver.id, minutes);

    if (state.offRoute) {
      alerts.push({
        driverId: driver.id,
        driverName: driver.name,
        rule: RULES.OFF_ROUTE.id,
        severity: RULES.OFF_ROUTE.severity,
        title: "Approved-route deviation",
        message: `${driver.name} deviated about ${state.offRoute.deviationKm} km from ${state.offRoute.approvedRoute} at ${formatMinutes(
          minutes
        )}. Return to the approved corridor or contact dispatch.`,
        date,
        scripted: true,
        detail: state.offRoute,
      });
    }

    if (state.speeding) {
      alerts.push({
        driverId: driver.id,
        driverName: driver.name,
        rule: RULES.SPEEDING.id,
        severity: RULES.SPEEDING.severity,
        title: "Speed limit exceeded",
        message: `${driver.name} recorded ${state.speeding.speedKmh} km/h in an ${
          state.speeding.limitKmh
        } km/h zone${state.speeding.road ? ` (${state.speeding.road})` : ""} at ${formatMinutes(
          minutes
        )}.`,
        date,
        scripted: true,
        detail: state.speeding,
      });
    }
  }

  return alerts.filter((alert) => byId.has(alert.driverId));
}

/* ========================================================================== */
/*  Formatting                                                                 */
/* ========================================================================== */

export function formatMinutes(minutes) {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatDateTime(ms) {
  return new Date(ms).toLocaleString("en-GB", {
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}
