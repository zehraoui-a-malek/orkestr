/**
 * Initial seed.
 *
 * The first dataset is hand-curated rather than random: it is the screen a
 * prospect sees when the app opens, so it must look plausible (real wilayas,
 * a sensible mix of priorities, one driver deliberately unavailable on one
 * day, one vehicle clearly oversized for most orders).
 *
 * `npm run seed` and the admin "Reset demo" button both rebuild exactly this.
 */
import bcrypt from "bcryptjs";
import { todayISO, addDays } from "./lib/dates.js";
import { DEMO_PASSWORD } from "./lib/data.js";
import { DEFAULT_REWARD_RULES } from "./lib/rewards.js";
import { APPROVED_ROUTES, buildScriptedEvents } from "./lib/demoEvents.js";
import { computeInspectionScore, DEFAULT_PASS_THRESHOLD } from "./services/inspectionService.js";
import { draftRating } from "./services/rewardsService.js";

export const DEFAULT_WEIGHTS = { deadline: 0.6, priority: 0.4 };

/** Local timestamp for "day D at H:MM", stored as ISO. */
function timestamp(isoDate, hours, minutes = 0) {
  const [y, mo, d] = isoDate.split("-").map(Number);
  return new Date(y, mo - 1, d, hours, minutes, 0, 0).toISOString();
}

/** Deterministic shuffle so the curated seed is reproducible. */
function seededShuffle(items, seed) {
  let state = seed >>> 0;
  const random = () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Build the full seed object (passwords hashed). */
export async function buildSeedData() {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const today = todayISO();
  const day = (n) => addDays(today, n);

  /* ---- vehicles -------------------------------------------------------- */
  const vehicles = [
    { id: "veh-1", type: "small", capacity: 300, label: "Renault Kangoo", plate: "16-2140-118" },
    { id: "veh-2", type: "medium", capacity: 900, label: "Isuzu NKR", plate: "16-3312-119" },
    { id: "veh-3", type: "medium", capacity: 900, label: "JAC 1040", plate: "09-4471-116" },
    { id: "veh-4", type: "large", capacity: 2000, label: "Mercedes Atego", plate: "31-5520-117" },
    { id: "veh-5", type: "medium", capacity: 900, label: "Hyundai HD72", plate: "19-6614-118" },
    { id: "veh-6", type: "small", capacity: 300, label: "Peugeot Partner", plate: "25-7710-120" },
  ];

  /* ---- transport providers --------------------------------------------- */
  // Large companies contract external carriers rather than employing every
  // driver. Drivers belong to a provider, which is what makes the
  // "same-provider replacement first" rule in the issue flow meaningful.
  const providers = [
    {
      id: "prv-1", name: "Bejaia Logistics", contactName: "Nadir Ould Ali",
      contactPhone: "+213 34 21 55 10", contactEmail: "ops@bejaialogistics.dz",
    },
    {
      id: "prv-2", name: "Trans-Sahara Express", contactName: "Samira Cherifi",
      contactPhone: "+213 29 77 40 12", contactEmail: "dispatch@transsahara.dz",
    },
    {
      id: "prv-3", name: "Mitidja Cargo", contactName: "Réda Bouzid",
      contactPhone: "+213 25 31 08 44", contactEmail: "contact@mitidjacargo.dz",
    },
  ];

  /* ---- drivers --------------------------------------------------------- */
  // One driver is unavailable on day 2 so the availability constraint is
  // visible in the demo instead of being theoretical.
  const availability = (unavailable = []) => {
    const calendar = {};
    for (let i = 0; i < 7; i++) calendar[day(i)] = !unavailable.includes(i);
    return calendar;
  };

  const drivers = [
    {
      id: "drv-1", name: "Karim Zeroual", vehicleId: "veh-4", providerId: "prv-1",
      maxDailyHours: 8, complianceScore: 96, phone: "+213 661 22 14 08",
      availability: availability(),
    },
    {
      id: "drv-2", name: "Sofiane Boukhalfa", vehicleId: "veh-2", providerId: "prv-1",
      maxDailyHours: 8, complianceScore: 88, phone: "+213 770 41 66 21",
      availability: availability([1]),
    },
    {
      id: "drv-3", name: "Amine Belkacem", vehicleId: "veh-3", providerId: "prv-2",
      maxDailyHours: 9, complianceScore: 74, phone: "+213 555 09 33 77",
      availability: availability(),
    },
    {
      id: "drv-4", name: "Rachid Ferhat", vehicleId: "veh-1", providerId: "prv-3",
      maxDailyHours: 7, complianceScore: 91, phone: "+213 699 87 12 45",
      availability: availability(),
    },
    {
      id: "drv-5", name: "Mehdi Amrani", vehicleId: "veh-5", providerId: "prv-3",
      maxDailyHours: 8, complianceScore: 63, phone: "+213 662 55 90 31",
      availability: availability([5]),
    },
  ];

  /* ---- orders ---------------------------------------------------------- */
  // Deadlines spread across today .. today+6, sizes mostly light with a few
  // heavy ones that only the large truck can take.
  // 49 orders. 37 of them fall inside the default 3-day window, which keeps
  // the fleet at roughly 95% of its available capacity — busy enough that
  // priorities genuinely compete for slots (and that changing the planning
  // weights visibly changes the plan). The rest are due later and appear when
  // the user extends the period to 7 days.
  const rawOrders = [
    // day 0
    ["Alger", 180, "High", 0], ["Blida", 420, "Medium", 0], ["Tipaza", 95, "Low", 0],
    ["Boumerdès", 260, "Medium", 0], ["Sétif", 610, "High", 0], ["Médéa", 130, "Low", 0],
    ["Alger", 340, "Medium", 0], ["Bouira", 75, "Low", 0], ["Oran", 880, "High", 0],
    ["Laghouat", 250, "High", 0], ["Jijel", 340, "Medium", 0], ["Skikda", 430, "Low", 0],
    // day 1
    ["Tizi Ouzou", 340, "Medium", 1], ["Alger", 120, "Medium", 1], ["Constantine", 900, "High", 1],
    ["Mostaganem", 150, "Low", 1], ["Chlef", 210, "Medium", 1], ["Béjaïa", 265, "Medium", 1],
    ["Guelma", 175, "Low", 1], ["Relizane", 460, "Medium", 1], ["Djelfa", 110, "Low", 1],
    ["Annaba", 520, "High", 1], ["Oran", 520, "High", 1], ["Batna", 340, "Medium", 1],
    ["Tiaret", 430, "Low", 1],
    // day 2
    ["Batna", 640, "High", 2], ["Mila", 130, "Low", 2], ["Sétif", 380, "Medium", 2],
    ["Tlemcen", 1450, "High", 2], ["Guelma", 175, "Medium", 2], ["Skikda", 240, "Low", 2],
    ["Bordj Bou Arréridj", 330, "High", 2], ["Sidi Bel Abbès", 205, "Medium", 2], ["Saïda", 140, "Low", 2],
    ["Biskra", 250, "High", 2], ["Mascara", 520, "Medium", 2], ["Ouargla", 610, "Low", 2],
    // day 3
    ["Batna", 520, "Medium", 3], ["Djelfa", 310, "Low", 3], ["M'Sila", 88, "High", 3], ["Jijel", 190, "Medium", 3],
    // day 4
    ["Tlemcen", 760, "High", 4], ["Béjaïa", 265, "Medium", 4], ["Médéa", 110, "Low", 4],
    // day 5
    ["Constantine", 330, "High", 5], ["Mostaganem", 190, "Medium", 5], ["Relizane", 460, "High", 5],
    // day 6
    ["Oran", 205, "Medium", 6], ["Skikda", 140, "Low", 6],
  ];

  // Orders arrive at the company in an arbitrary order, not grouped by
  // deadline. A deterministic shuffle keeps the demo reproducible while
  // making the FIFO baseline behave like a real inbox (it front-loads
  // whatever arrived first, and misses the deadlines that arrive later).
  const shuffledOrders = seededShuffle(rawOrders, 7);

  const orders = shuffledOrders.map(([destination, size, priority, offset], i) => ({
    id: `ord-${i + 1}`,
    reference: `CMD-${String(i + 1).padStart(3, "0")}`,
    destination,
    size,
    priority,
    deadlineDate: day(offset),
    status: "pending",
    assignedDriverId: null,
    assignedDate: null,
    createdAt: new Date().toISOString(),
  }));

  // A handful of completed deliveries from the previous days, so the rewards
  // leaderboard is not an empty screen on first open. They are outside the
  // planning period, and one of them is deliberately late: the star rule must
  // be visible, not merely described.
  const historicalOrders = [
    {
      id: "ord-h1", reference: "CMD-H01", destination: "Alger", size: 120,
      priority: "Medium", deadlineDate: day(-1), assignedDriverId: "drv-1",
      assignedDate: day(-1), deliveredAt: timestamp(day(-1), 15, 10),
    },
    {
      id: "ord-h2", reference: "CMD-H02", destination: "Blida", size: 90,
      priority: "Low", deadlineDate: day(-1), assignedDriverId: "drv-1",
      assignedDate: day(-1), deliveredAt: timestamp(day(-1), 16, 40),
    },
    {
      id: "ord-h3", reference: "CMD-H03", destination: "Oran", size: 300,
      priority: "High", deadlineDate: day(-1), assignedDriverId: "drv-5",
      assignedDate: day(-1), deliveredAt: timestamp(day(-1), 19, 30),
    },
    {
      // Late by three days → −2 stars, still clean otherwise.
      id: "ord-h4", reference: "CMD-H04", destination: "Chlef", size: 150,
      priority: "Medium", deadlineDate: day(-2), assignedDriverId: "drv-5",
      assignedDate: day(-2), deliveredAt: timestamp(day(-1), 12, 0),
    },
    {
      // The seeded night-driving alert is dated yesterday → −1 star.
      id: "ord-h5", reference: "CMD-H05", destination: "Sétif", size: 200,
      priority: "Medium", deadlineDate: day(-1), assignedDriverId: "drv-3",
      assignedDate: day(-1), deliveredAt: timestamp(day(-1), 17, 20),
    },
    {
      id: "ord-h6", reference: "CMD-H06", destination: "Jijel", size: 160,
      priority: "Low", deadlineDate: day(-2), assignedDriverId: "drv-3",
      assignedDate: day(-2), deliveredAt: timestamp(day(-2), 16, 0),
    },
  ].map((order) => ({
    ...order,
    status: "delivered",
    createdAt: timestamp(day(-3), 9, 0),
  }));

  const allOrders = [...orders, ...historicalOrders];

  // Ratings are computed from the same rule the running app uses, so the seed
  // can never drift from the product logic.
  const seedAlerts = buildSeedAlerts(today);
  const deliveryRatings = historicalOrders
    .map((order) => draftRating(order, { alerts: seedAlerts, inspectionPassed: true }))
    .filter(Boolean);

  /* ---- users ----------------------------------------------------------- */
  const users = [
    {
      id: "usr-1", name: "Amina Benali", email: "admin@orkestr.dz",
      passwordHash, role: "admin", driverId: null, active: true,
    },
    {
      id: "usr-2", name: "Yacine Haddad", email: "dispatcher@orkestr.dz",
      passwordHash, role: "dispatcher", driverId: null, active: true,
    },
    {
      id: "usr-3", name: "Karim Zeroual", email: "karim@orkestr.dz",
      passwordHash, role: "driver", driverId: "drv-1", active: true,
    },
    {
      id: "usr-4", name: "Sofiane Boukhalfa", email: "sofiane@orkestr.dz",
      passwordHash, role: "driver", driverId: "drv-2", active: true,
    },
  ];

  return {
    users,
    drivers,
    vehicles,
    providers,
    orders: allOrders,
    settings: { weights: { ...DEFAULT_WEIGHTS } },
    plan: null,
    activePeriod: { start: today, end: day(2) },

    /* ---- Phase 2: live operations --------------------------------------- */
    // Status log per driver. Timestamps are local ISO strings; the simulator
    // appends to these while it runs (marked source: "simulator").
    statusLogs: buildStatusLogs(today),
    // Two historical violations are seeded so the notification feed is not
    // empty on first open, and so the demo has something to resolve.
    alerts: seedAlerts,
    // One driver has already reported a problem: the issue flow can be shown
    // immediately, without waiting for someone to break down.
    issues: [
      {
        id: "iss-1",
        driverId: "drv-3",
        affectedDate: today,
        affectedOrderIds: [],
        type: "vehicle_breakdown",
        note: "Gearbox warning light on the JAC. The truck is at the garage in Sétif and cannot take today's route.",
        status: "reported",
        reportedAt: new Date().toISOString(),
      },
    ],
    liveConfig: { timeScale: 6, running: true },

    /* ---- Phase 2 extras: inspections, scripted signals, rewards --------- */
    inspections: buildSeedInspections(today),
    approvedRoutes: APPROVED_ROUTES.map((route) => ({ ...route })),
    scriptedEvents: buildScriptedEvents(drivers),
    deliveryRatings,
    rewardRules: DEFAULT_REWARD_RULES.map((rule) => ({ ...rule })),

    // Demo requests captured by the public landing page. Empty until someone
    // submits the "Demander une démo" form.
    leads: [],

    meta: {
      dataVersion: 1,
      seededAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      demo: true,
    },
  };
}

/* ========================================================================== */
/*  Phase 2 seed helpers                                                       */
/* ========================================================================== */

/**
 * Status log history for yesterday, so the compliance rules have something
 * real to read before the simulation has run for a single second.
 *
 *   drv-2  finished at 23:30 → less than 9 h before today's 08:00 start.
 *   drv-3  was still driving at 20:40 → inside the night window.
 *   drv-5  drove 06:00 → 10:30 with no 30-minute rest → 4 h 30 continuous.
 */
function buildStatusLogs(today) {
  const yesterday = addDays(today, -1);
  const stamp = (date, h, m) => {
    const [y, mo, d] = date.split("-").map(Number);
    return new Date(y, mo - 1, d, h, m, 0, 0).toISOString();
  };

  return {
    // Sofiane's log is deliberately short enough that it does NOT trip the
    // 4-hour continuous-driving rule: the demo needs exactly one pre-shift
    // alert for him (the 23:30 finish), not two. Each streak here is under
    // four hours, and the 14:50 → 21:00 gap is a long qualifying rest.
    "drv-2": [
      { status: "driving", timestamp: stamp(yesterday, 14, 0), source: "driver" },
      { status: "stopped", timestamp: stamp(yesterday, 14, 50), source: "driver" },
      { status: "driving", timestamp: stamp(yesterday, 21, 0), source: "driver" },
      { status: "stopped", timestamp: stamp(yesterday, 23, 30), source: "driver" },
    ],
    "drv-3": [
      { status: "driving", timestamp: stamp(yesterday, 20, 40), source: "driver" },
      { status: "stopped", timestamp: stamp(yesterday, 21, 10), source: "driver" },
    ],
    "drv-5": [
      { status: "driving", timestamp: stamp(yesterday, 6, 0), source: "driver" },
      { status: "stopped", timestamp: stamp(yesterday, 10, 30), source: "driver" },
    ],
  };
}

/**
 * Inspection history.
 *
 * veh-1 fails its most recent inspection (tyres + bodywork), which removes its
 * driver from dispatch until the vehicle is repaired and re-inspected — the
 * rule is visible in the demo, not just documented.
 * veh-5 passes but its insurance expires in 18 days, which exercises the
 * expiry reminder without breaking the plan.
 */
function buildSeedInspections(today) {
  const okItems = (overrides = {}) => ({
    controleTechnique: { valid: true, expiryDate: addDays(today, 240) },
    documents: { valid: true, expiryDate: addDays(today, 180) },
    tires: { ok: true, note: "" },
    firstAidKit: { present: true },
    fireExtinguisher: { present: true },
    bodywork: { ok: true, note: "" },
    ...overrides,
  });

  const make = (id, vehicleId, daysAgo, items, note) => ({
    id,
    vehicleId,
    inspectedAt: timestamp(addDays(today, -daysAgo), 9, 30),
    inspectedBy: "Amina Benali",
    inspectedById: "usr-1",
    items,
    score: computeInspectionScore(items),
    passThreshold: DEFAULT_PASS_THRESHOLD,
    note,
  });

  return [
    make("insp-1a", "veh-1", 42, okItems(), "Annual inspection — passed"),
    make(
      "insp-1b",
      "veh-1",
      3,
      okItems({
        tires: { ok: false, note: "Front tyres below the wear marker" },
        bodywork: { ok: false, note: "Crack in the rear door" },
      }),
      "Failed: tyres and rear door — vehicle held at the depot"
    ),
    make("insp-2", "veh-2", 12, okItems(), "Routine inspection"),
    make("insp-3", "veh-3", 9, okItems(), "Routine inspection"),
    make("insp-4", "veh-4", 6, okItems(), "Routine inspection"),
    make(
      "insp-5",
      "veh-5",
      8,
      okItems({ documents: { valid: true, expiryDate: addDays(today, 18) } }),
      "Insurance expires soon — renewal requested"
    ),
    make("insp-6", "veh-6", 20, okItems(), "Routine inspection"),
  ];
}

/** Two unresolved historical alerts, matching what the monitor would raise. */
function buildSeedAlerts(today) {
  const yesterday = addDays(today, -1);
  const stamp = (date, h, m) => {
    const [y, mo, d] = date.split("-").map(Number);
    return new Date(y, mo - 1, d, h, m, 0, 0).toISOString();
  };

  return [
    {
      id: "alr-seed-1",
      driverId: "drv-5",
      driverName: "Mehdi Amrani",
      rule: "continuous_driving",
      severity: "high",
      title: "Continuous driving limit exceeded",
      message:
        "Mehdi Amrani drove 4h30 without a 30-minute rest (06:00 → 10:30 yesterday). A break was legally required.",
      date: yesterday,
      source: "live",
      createdAt: stamp(yesterday, 10, 30),
      resolved: false,
      resolvedAt: null,
    },
    {
      id: "alr-seed-2",
      driverId: "drv-3",
      driverName: "Amine Belkacem",
      rule: "night_driving",
      severity: "critical",
      title: "Night driving",
      message:
        "Amine Belkacem was driving at 20:40 yesterday, inside the 20:00–05:00 window. Stop and rest until 05:00.",
      date: yesterday,
      source: "live",
      createdAt: stamp(yesterday, 20, 40),
      resolved: false,
      resolvedAt: null,
    },
  ];
}
