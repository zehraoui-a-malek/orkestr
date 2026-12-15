# Orkestr

**Delivery planning and prioritization for companies that operate their own fleet.**

**Live demo:** <https://orkestr-beta.vercel.app> · **API health:** <https://orkestr-api.onrender.com/api/health>
Demo accounts are in [section 2](#2-demo-accounts) (password `orkestr123`).

Orkestr turns a pile of delivery commands into a 1–7 day plan that respects each order's
deadline and priority, each driver's vehicle capacity, legal daily driving hours and
day-by-day availability — and then shows *why* every order landed where it did, next to
what a FIFO spreadsheet would have done.

> University Lean Startup MVP. Real application, demo-grade infrastructure: JSON-file
> storage, a single JWT secret, no production hardening. See [Limitations](#10-limitations).

Phase 2 adds a **live operations** screen (map, compliance alerts, driver issue
reporting) and **multi-stop route sequencing**. Every position on that map is
**simulated** from the plan — there is no GPS device. Read
[Live operations](#5-live-operations-simulation) before demoing it.

The Phase 2 extras add **vehicle safety inspections** (a failed checklist blocks
dispatch), **driver ratings and monthly reward tiers**, and **scripted
off-route / speeding / night reminders**. Phase 3 adds the **public landing
page**, a **rule-based FAQ chatbot** and **launch pricing**. The prices are a
hypothesis, not a validated commercial offer, and the chatbot is deliberately
not an LLM — both points are stated again in
[Landing page, chatbot and pricing](#6-landing-page-chatbot-and-launch-pricing).

---

## 1. Quick start

Requirements: **Node.js ≥ 18** and npm ≥ 9.

```bash
npm install     # installs the root, backend and frontend (npm workspaces)
npm run dev     # starts the API on :4000 and the SPA on :5173
```

Open **http://localhost:5173**.

One command is enough. If you prefer two terminals:

```bash
npm run dev -w backend    # Express API  → http://localhost:4000
npm run dev -w frontend   # Vite dev server → http://localhost:5173
```

The Vite dev server proxies `/api` to `http://localhost:4000`, so the browser only ever
talks to its own origin (no CORS setup needed). Override the proxy target with
`VITE_API_PROXY` if the API runs elsewhere.

Other scripts:

| Command | What it does |
|---|---|
| `npm run seed` | Deletes `backend/data/db.json` and rebuilds the curated demo dataset |
| `npm test` | Runs the engine, compliance, inspection, rewards, chat and simulator unit tests (`node --test`) |
| `npm run build` | Builds the production frontend into `frontend/dist` |

The database file is created and seeded automatically on the first API start, so a fresh
clone is immediately demoable. Delete `backend/data/db.json` to start over.

---

## 2. Demo accounts

All accounts use the password **`orkestr123`**. The login screen has one-click buttons for
each of them.

| Role | Email | What they can do |
|---|---|---|
| **Admin** | `admin@orkestr.dz` | Everything: accounts, drivers, vehicles, orders, planning weights, plan generation, demo data |
| **Dispatcher** | `dispatcher@orkestr.dz` | Orders CRUD, plan generation; read-only fleet. No accounts, no weights |
| **Driver** | `karim@orkestr.dz` | Own deliveries, own availability, driving-status toggle, report an issue, mark delivered, read-only compliance |
| **Driver** | `sofiane@orkestr.dz` | Same, second driver — useful to show the server-side scoping |

The seeded fleet has **5 drivers across 3 transport providers**; only the two driver
accounts above have logins. The live map shows *all* five because the admin/dispatcher
view is fleet-wide.

Trying to open another role's URL redirects you to your own dashboard; trying to call
another role's endpoint returns `403` (the API is the real boundary).

---

## 3. Project structure

```
orkestr/
├── backend/
│   ├── data/db.json               # JSON store (generated, gitignored)
│   ├── src/
│   │   ├── services/
│   │   │   ├── planningEngine.js   # ← THE PRODUCT: pure, tested, commented
│   │   │   ├── complianceMonitor.js# legal rules + scripted demo events
│   │   │   ├── positionSimulator.js# plan → timeline → position on a polyline
│   │   │   ├── liveHub.js          # demo clock, OSRM cache, SSE fan-out
│   │   │   ├── planService.js      # generate + store + sync pre-shift alerts
│   │   │   ├── issueService.js     # decorate issues, rank replacements
│   │   │   ├── inspectionService.js# checklist score, expiry, dispatch gate
│   │   │   ├── rewardsService.js   # delivery stars, monthly tiers, leaderboard
│   │   │   ├── chatEngine.js       # deterministic FAQ matcher (no LLM)
│   │   │   └── demoData.js         # random fleet/order generator
│   │   ├── routes/                 # auth, users, drivers, vehicles, orders,
│   │   │                           # plan, driver (self), live, alerts, issues,
│   │   │                           # providers, settings, stats, demo,
│   │   │                           # inspections, rewards, public (chat/leads)
│   │   ├── middleware/auth.js      # JWT verification + role guards
│   │   ├── lib/                    # dates, wilaya coords, OSRM, FAQ content,
│   │   │                           # approved routes + scripted events
│   │   ├── store.js                # lowdb wrapper with a write queue + dataVersion
│   │   ├── seed.js                 # curated demo dataset
│   │   └── server.js
│   └── test/                       # engine, compliance, positions, inspections,
│                                   # rewards, chat engine
├── frontend/
│   └── src/
│       ├── pages/{admin,dispatcher,driver}/ + Landing.jsx + Login.jsx
│       ├── components/             # Layout, LiveMap, PlanBoard, inspection UI,
│       │                           # ChatWidget, Logo, NotificationBell, UI kit
│       ├── context/                # AuthContext, LiveContext (one shared SSE feed)
│       └── lib/                    # api client, formatting, constants
└── package.json                    # npm workspaces + concurrently
```

Stack: React 18 + Vite + React Router 6 + Tailwind (class-based dark mode) + Leaflet +
framer-motion + lucide icons + Space Grotesk on the front; Node + Express 5 + lowdb +
JWT + bcryptjs on the back.

---

## 4. The planning algorithm

`backend/src/services/planningEngine.js` exports pure functions and touches no database,
no HTTP and no clock:

```js
generatePlan(drivers, orders, periodStart, periodEnd, weights)
generatePlanFIFO(drivers, orders, periodStart, periodEnd)   // baseline
comparePlans(optimized, naive, orders)
```

Four rules, in order:

1. **Urgency first.** Every order gets a score
   `wDeadline × deadlineUrgency + wPriority × priorityScore`, with `High = 1`,
   `Medium = 0.5`, `Low = 0` and urgency going from 1 (due on the first day of the period)
   to 0 (due on the last day). The two weights are the admin's sliders and are normalised
   to sum to 1.
   The tie-breakers are **priority-neutral** on purpose: if a same-score tie were broken by
   priority, an admin who set the priority weight to 0 would still get priority-ordered
   plans, and the slider would be decorative.
2. **Just-in-time placement.** Each order is placed on the **latest day that still meets
   its deadline**, spilling to earlier days only when that day is full. Front-loading
   everything onto day 1 would technically satisfy every deadline and produce a useless
   plan; scheduling just-in-time spreads the load and keeps early capacity free.
3. **Best-fit driver.** Among the drivers who can legally take the order that day, pick the
   one with the most remaining capacity and hours, with a bonus for a driver already going
   to the same wilaya (route consolidation) and a small bonus for a better compliance score.
4. **Never force it.** If no driver can take an order within the period, the order is
   returned as `unassigned` **with a human-readable reason** instead of an illegal
   assignment.

### The planning time model (the question every prospect asks)

The **planning engine** still uses no GPS and no road-distance data. (Phase 2 added OSRM
road geometry for drawing the route on the map; it does not feed back into the planning
decision — see below.) The cost of a stop is estimated as:

| Component | Value |
|---|---|
| Handling per stop | **25 min** |
| Loading factor | **+30 min per 1,000 units** of load |
| Travel per wilaya change | **45 min** (0 if the next stop is in the same wilaya) |
| Route start | **08:00** |

The same numbers are served by `GET /api/plan/time-model` and displayed in the UI, so the
plan and its explanation can never drift apart. The model is deliberately crude but
explainable: heavy loads cost more, and serving several stops in one wilaya is genuinely
cheaper — which is the behaviour the consolidation bonus rewards. When real distance data
arrives, only `travelMinutes` / `serviceMinutes` change.

Phase 2 adds **stop resequencing**: after the engine fixes *which* orders a driver gets on
a day, a nearest-neighbour pass plus 2-opt refinement reorders those stops (depot →
nearest → … → depot) and the assignment carries a numbered `stops[]` list with its own
ETAs. This changes the **order** of the stops, not whether an order fits: capacity, legal
hours, availability and deadlines are still decided by the engine above. The map's OSRM
geometry is a more realistic *drawing* of the same plan, not a new optimizer.

### Baseline comparison

Alongside the optimised plan, the API computes a **FIFO** plan for the same data: orders in
arrival order, each dropped into the first (day, driver) slot with room, ignoring priority
and deadlines. It obeys the same legal limits, so the difference it shows is purely about
*ordering*. On the seeded dataset the board typically reads:

- **Orkestr** — 35 of 37 in-period orders assigned, **0 late**, ~89 % utilisation
- **FIFO** — 36 assigned but **12 late**, 5 of them high priority

Both plans are returned by `POST /api/plan/generate` (`plan.comparison`) and rendered
side by side on the planning board.

### Regeneration is visible, not implied

Every mutation bumps `meta.dataVersion`. A stored plan keeps the version it was computed
from, so after any edit the UI can say **"inputs changed — recalculate"** instead of quietly
showing a stale plan. Pressing *Recalculate* re-runs the engine and the board updates.

---

## 5. Live operations (simulation)

The **Live operations** screen (admin and dispatcher) puts the plan on a map: trucks,
numbered stops, road routes, a driver detail panel, a compliance-alert feed and a
driver-issue inbox. All of it is fed by one server-pushed snapshot.

### Honesty: the positions are simulated

> **There is no GPS device, no telematics unit and no connection to a real truck.** The
> backend replays the published plan on a demo clock. The map shows a permanent
> "Simulated positions — demo mode" badge, and this README says it plainly: do not present
> the moving trucks as live tracking.

What *is* real:

- **Road geometry** comes from the public **OSRM demo server** over **OpenStreetMap**
  data. If OSRM is unreachable the route becomes a dashed straight line and is labelled
  `source: "straight"`.
- **Compliance rules** read real timestamps from the driver status log. The evaluator is
  pure and takes `now` as an argument.
- **Issues and reassignments** are real records: reassigning actually re-runs the planning
  engine.

### Demo clock

The live hub ticks once per second and advances a simulated clock (default **6 simulated
minutes per real second**, i.e. a 14-hour day in about 2.3 minutes). An admin can change
the speed (1/3/6/12/30/60) or pause it. The clock wraps at 22:00 so a demo never ends on a
dead map. Admins and dispatchers share **one `EventSource`**; if the stream cannot open,
the client falls back to polling `GET /api/live/state` every 4 s.

Because `EventSource` cannot send an `Authorization` header, the stream accepts the JWT as
`?token=...` and validates it exactly like the header route.

### Compliance rules

`backend/src/services/complianceMonitor.js` implements three rules and returns a status
plus zero or more alerts. One alert exists per `(driver, rule, violation date)`; resolving
it acknowledges that violation and does not re-arm it.

| Rule | Limit | What resets it |
|---|---|---|
| **Pre-shift rest** | at least **9 h** between the previous duty's end and the next shift's start | — (checked per day from the plan and the log) |
| **Continuous driving** | **4 h** without a break | any non-driving state lasting **≥ 30 min** (a 5-min loading stop does not) |
| **Night driving** | no driving between **20:00 and 05:00** | — |

Two refinements are layered on top:

- A **soft reminder** is raised when a driver is still driving at **19:45**, before the
  hard 20:00 cutoff. It is a warning, not a violation.
- The **pre-shift rest** alert is escalated in severity when the planned day is a
  long-distance one. The rule and its 9-hour limit do not change; only the urgency shown to
  the dispatcher does.

### Extended scripted signals (demo only)

The alert feed also demonstrates **off-route deviations** and **speeding**. These are
**static, pre-scripted events**, not GPS route-matching or speed computation:

- `drv-1` (Karim) — 92 km/h in an 80 km/h zone on the RN5 at 11:20.
- `drv-2` (Sofiane) — 3.4 km off the approved Rocade Sud at 10:10, plus the soft 19:45
  stop reminder.
- `drv-3` — still driving after 20:00, which triggers the hard night violation.

They live in `backend/src/lib/demoEvents.js` and are labelled **"scripted demo"** in the
UI. A real deployment would receive the same event shape from the driver's phone or a
telematics unit; this MVP does not pretend to derive it from a trace.

### Vehicle inspections (dispatch gate)

An admin records a six-point checklist: contrôle technique, insurance/registration
documents, tyres, first-aid kit, fire extinguisher and bodywork. The score is the
**equal-weighted average** of the checks, and the pass threshold is configurable (80 by
default).

The gate is real, not a warning:

- a missing inspection blocks the vehicle;
- a score below the threshold blocks it;
- an **expired** legal document blocks it even if the arithmetic score passes.

`inspectionService` is consumed by `planningEngine` / `planService`, so a blocked vehicle's
driver is simply not offered as a candidate. The admin vehicles page shows the score,
the reason, the history and the expiry reminders.

### Driver ratings and rewards (informational)

Every **delivered** order gets one idempotent rating:

| Event | Stars |
|---|---|
| Clean, on-time delivery | starts at **5** |
| Late delivery | **−2** |
| Each distinct compliance violation that day | **−1** |
| Vehicle failed inspection at departure | **−2** |
| Floor | **0** |

Stars aggregate per driver and per month. The admin configures **reward tiers**
(e.g. 50 stars → 5 000 DA) and sees a leaderboard; the driver sees their progress. This is
**informational only**: the app records that a tier was reached and processes **no payment,
payslip entry or bank transfer**.

### Driver issues and reassignment

1. The driver reports an issue (whole day, or specific stops) from their phone.
2. Admin/dispatcher acknowledges it; `suggestionsFor` ranks replacements — **same
   provider first**, then remaining capacity, then compliance score.
3. Reassigning **pins** the affected orders to the replacement and regenerates the plan.
   A whole-day issue also marks the reporter unavailable that day. The engine still
   enforces capacity and hours; anything that no longer fits is returned as a warning, not
   silently overloaded.

The planning board marks orders covered by an open issue with an **At risk** badge, and
the header bell merges open alerts and issues (newest first).

### Transport providers

Every driver belongs to a **transport provider** (the company that supplies the truck and
driver). The admin manages them under *Transport providers*; deleting a provider that still
has drivers is refused by the API so drivers are never orphaned. Same-provider
replacements are preferred during reassignment.

---

## 6. Landing page, chatbot and launch pricing

`/` is a public landing page; `/login` is the app entry point, and unknown paths redirect
to `/`. The page states the problem, the four-step flow, the real features, the compliance
rules, the prices and the limits. It deliberately contains **no invented customers, logos
or usage statistics**.

### The chatbot is rule-based by design

`POST /api/chat` matches the question against a hand-written FAQ
(`backend/src/lib/faq.js`) with a deterministic keyword scorer. It returns
`{ engine: "rules-v1", llm: false, intent, confidence, answer, quickReplies }`.

Why not an LLM in this phase:

- no paid API key and no per-message cost in a student demo;
- answers cannot hallucinate a price, a customer or a capability;
- the honesty statements (simulated GPS, informational rewards, launch prices) are written
  once and cannot drift.

An **LLM proxy is Phase 4 future work**: the server would call the model, keep the key off
the browser, and still fall back to the FAQ when confidence is low. It is **not
implemented**. The UI labels the assistant "règles, pas IA générative" (rules, not
generative AI).

The **"Demander une démo"** form posts to `POST /api/leads` and stores the request in the
JSON file. No email is sent, no meeting is booked automatically and no payment is taken.
Admins can read the captured leads through `GET /api/leads`.

### Pricing: a launch hypothesis, not a validated offer

| Plan | Launch price | Scope |
|---|---|---|
| **Essentiel** | **9 900 DA / month** | up to 5 drivers |
| **Croissance** | **2 500 DA / driver / month** | highlighted; 15 drivers ≈ 37 500 DA / month |
| **Entreprise** | **Sur devis** | from ~2 000 DA / driver / month + setup |

> **These prices are a launch hypothesis pending field validation.** They were chosen to
> start conversations with small Algerian fleets, not derived from a cost model or from
> paying customers. They are subject to change after real feedback. The app itself
> processes no subscription and no payment.

---

## 7. Features per role

**Admin** — KPI dashboard, fleet utilisation, plan status; **live operations** (map, demo
speed, alerts, issues); accounts, drivers (vehicle, max hours, compliance, availability
calendar), vehicles with **inspection score/history**, **transport providers**, all orders;
**driver rewards** (leaderboard, tier editor, rebuild); planning-weight sliders with a live
score preview; plan generation; "generate random fleet" and "reset demo".

**Dispatcher** — orders CRUD, plan generation, the planning board, **live operations and
the driver-issue inbox**, read-only drivers, vehicles and inspections. No access to
accounts, providers, reward tiers or planning rules (enforced by the API).

**Driver** — a single-column, mobile-friendly screen: own deliveries grouped by day in
route order with ETAs, availability switches for the next 7 days, a **driving / resting /
stopped toggle** that feeds the compliance rules, **"report an issue"** (whole day or
selected stops), "mark delivered", a **rewards progress card** (stars, tier, recent
deliveries), the **vehicle inspection status and expiry warning**, and a read-only
compliance panel with the live continuous-driving countdown.

The in-app **rule-based assistant** is available on every authenticated page from the
floating button; the public landing page embeds the same widget.

The plan board shows, for every stop, a tooltip with the engine's reasons ("High priority ·
deadline on this delivery day", "placed N days before its deadline — latest free slot…",
"chosen over 3 other legal drivers…"), the resequenced stop number and ETA, and an
**At risk** badge when an open driver issue covers the order. The unassigned list keeps its
reasons.

---

## 8. API

All routes except `POST /api/auth/login`, `POST /api/chat`, `GET /api/chat/faq` and
`POST /api/leads` require `Authorization: Bearer <token>`.

| Method & path | Roles |
|---|---|
| `POST /api/auth/login` · `GET /api/auth/me` | public · any |
| `GET /api/stats` | admin, dispatcher |
| `GET/POST/PUT/DELETE /api/orders` · `PUT /api/orders/:id/status` | admin, dispatcher (status: driver too, own orders only) |
| `GET /api/orders/mine` | driver |
| `GET/POST/PUT/DELETE /api/drivers` · `GET /api/drivers/:id/status-log` | read: admin+dispatcher · write: admin |
| `GET/POST/PUT/DELETE /api/vehicles` | read: admin+dispatcher · write: admin |
| `GET /api/inspections` · `GET /api/inspections/summary` · `GET /api/inspections/vehicles/:id` | admin, dispatcher |
| `POST /api/inspections` | admin (score computed server-side) |
| `GET /api/rewards/summary` · `GET /api/rewards/me` | admin+dispatcher · driver (own) |
| `GET/POST/PUT/DELETE /api/rewards/rules` · `POST /api/rewards/rebuild` | admin |
| `GET/POST/PUT/DELETE /api/providers` | read: admin+dispatcher · write: admin |
| `GET/POST/PUT/DELETE /api/users` | admin |
| `GET/PUT /api/settings` | admin |
| `POST /api/plan/generate` · `GET /api/plan/current` · `GET /api/plan/time-model` | generate: admin+dispatcher |
| `GET /api/driver/summary` · `POST /api/driver/availability` | driver |
| `POST /api/driver/status` · `GET /api/driver/status-log` | driver |
| `GET /api/live/state` · `GET /api/live/stream?token=…` · `GET/PUT /api/live/config` | admin, dispatcher (config: admin) |
| `GET /api/alerts` · `PUT /api/alerts/:id/resolve` · `GET /api/alerts/rules` | admin, dispatcher |
| `GET /api/issues` · `POST /api/issues` | read: admin+dispatcher · create: driver |
| `PUT /api/issues/:id/acknowledge` · `POST /api/issues/:id/reassign` | admin, dispatcher |
| `POST /api/chat` · `GET /api/chat/faq` · `POST /api/leads` | **public** |
| `GET /api/leads` | admin |
| `POST /api/demo/seed` · `POST /api/demo/reset` | admin |

The period is validated server-side: a span longer than **7 days** is rejected with
`A planning period cannot exceed 7 days`.

---

## 9. Data model

```
User     { id, name, email, passwordHash, role, driverId, active }
Provider { id, name, contactName, contactPhone, contactEmail }
Driver   { id, name, vehicleId, providerId, maxDailyHours, complianceScore,
           phone, availability: { "YYYY-MM-DD": boolean } }
Vehicle  { id, type: small|medium|large, capacity, label, plate }
Order    { id, reference, destination, size, priority, deadlineDate,
           status: pending|assigned|delivered, assignedDriverId, assignedDate }
Plan     { periodStart, periodEnd, days[], unassigned[], metrics, comparison,
           dataVersion, generatedAt }
StatusLog{ [driverId]: [{ status: driving|resting|stopped, timestamp, source }] }
Alert    { id, driverId, rule, severity, title, message, date, source,
           createdAt, resolved, resolvedAt }
Issue    { id, driverId, affectedDate, affectedOrderIds[], type, note,
           status: reported|acknowledged|resolved, reportedAt,
           replacementDriverId?, reassignedOrderIds? }
Inspection { id, vehicleId, inspectedAt, inspectedBy, items, summary,
             passThreshold, note }
Rating   { id, orderId, driverId, month, starsEarned, maxStars, reasons[],
           createdAt }
RewardRule { id, starsRequired, rewardType: money|other, rewardValue, label }
Lead     { id, name, company, email?, phone?, fleetSize, message, source,
           status: new, createdAt }
```

The seed also contains **approved routes** (`apr-*`) and **scripted events**
(`evt-speed-1`, `evt-offroute-1`, status events) used by the demo alert feed. The
`scripted: true` marker travels with the event and is shown in the UI.

An assignment inside `Plan.days[]` also carries a resequenced `stops[]` list
(`{ sequence, orderId, wilaya, eta, arrivalMinutes, departureMinutes, travelMinutes,
serviceMinutes, lat, lng }`), `routeStartMinutes` and `routeEndMinutes`.

Vehicle capacities are fixed by type: **small 300 kg, medium 900 kg, large 2,000 kg**.
Orders, drivers, vehicles, providers and accounts can all be created, edited and deleted
from the UI — the seed is a starting point, not a fixture.

---

## 10. Limitations (read this before the Q&A)

- **Security is demo-grade.** One shared `JWT_SECRET` (override with the env var of the same
  name), 8-hour tokens, no refresh rotation, no rate limiting, no CSRF protection, no
  password policy beyond a 6-character minimum. Passwords are hashed with bcrypt and
  authorisation *is* enforced server-side, including the rule that a driver can only ever
  read or update their own deliveries. The SSE stream puts the token in the query string,
  which is acceptable for a local demo but should be a short-lived stream ticket in
  production.
- **No real database.** The whole dataset is one JSON file (`backend/data/db.json`) with
  serialized writes. Fine for a demo on one machine, not for concurrent production use.
- **Positions are simulated, not live tracking.** There is no GPS or telematics
  integration: the backend replays the published plan on a demo clock, and the map says so.
  Road geometry uses the public **OSRM demo server** (best-effort, rate-limited, no SLA);
  when it is unreachable the map falls back to a dashed straight line.
- **The planning cost model is still the crude one** (25 min/stop, 45 min per wilaya
  change). OSRM and stop resequencing improve the drawing and the stop order, not the
  capacity/deadline decision.
- **SSE is single-process.** The live hub keeps its clock and subscribers in memory, so it
  fits one API instance and resets on restart. `npm run dev` is exactly that setup.
- **Compliance is fed by a status log**, self-reported by the driver (or written by the
  simulator in demo mode). It is not read from a vehicle bus.
- **The heuristic is greedy, not an optimal VRP solver.** It is explainable and fast, but a
  better assignment can exist in principle. That trade-off is deliberate for this phase.
- **Inspections are human-entered, not sensor data.** The score is a simple equal-weighted
  checklist; it is an operational gate, not a certification. An expired document blocks
  dispatch, but the app cannot verify the document itself.
- **Off-route and speeding events are scripted.** They exist to demonstrate the alert UX;
  they are not computed from GPS or map-matching and are labelled `scripted demo` in the UI.
- **Rewards are informational.** The app records stars and the tier reached. It does not
  run payroll, calculate a bonus payment or execute a transfer.
- **The chatbot is a rule-based FAQ, not an LLM.** It can only answer from its written
  knowledge base and falls back to the demo form. An LLM proxy is Phase 4 future work and
  is not implemented.
- **Pricing is a launch hypothesis.** The DA amounts are a starting point for field
  interviews, not a validated price list. No checkout or subscription exists.
- **Nothing is sent anywhere.** No email, no SMS, no push notifications. A demo lead is
  only written to the JSON file; someone has to read it from the admin API/UI.

---

## 11. Tests

```bash
npm test
```

**86 unit tests** across the pure modules, no fixtures on disk:

- `planningEngine.test.js` — just-in-time placement, capacity and legal-hour enforcement,
  availability, honest unassigned reasons, determinism, the weight trade-off, the FIFO
  baseline, stop resequencing (nearest-neighbour + 2-opt) and pinned reassignment.
- `complianceMonitor.test.js` — the night window (including crossing midnight), the
  4-hour streak with and without a qualifying break, the overnight stop that counts as
  rest, and pre-shift rest using the later of plan end and logged activity.
- `positionSimulator.test.js` — the plan → timeline arithmetic and the "where on the
  polyline" lookup, including before departure, mid-leg, at a stop and after the route.
- `inspectionService.test.js` — checklist scoring, the pass threshold, expired documents
  and the dispatch-eligibility consequences.
- `eligibility.test.js` — the planning engine really excludes a vehicle/driver blocked by
  a missing or failed inspection.
- `rewardsService.test.js` — rating rules (late, violations, failed inspection, floor),
  idempotency, monthly aggregation, tier selection and leaderboard ordering.
- `extendedMonitor.test.js` — the soft 19:45 reminder, the long-distance severity upgrade
  and the scripted off-route/speeding events.
- `chatEngine.test.js` — accent normalisation, pricing/GPS/compliance/rewards intents,
  quick-reply labels and the fallback path.

They run in well under a second.

---

## 12. Reading order for the defense

1. `backend/src/services/planningEngine.js` — the file header explains the problem, the
   method and the time model in prose; the code below is short and commented.
2. `backend/src/services/complianceMonitor.js` — the three rules as pure functions with
   `now` injected: easy to test, easy to explain.
3. `backend/src/services/positionSimulator.js` + `liveHub.js` — how a plan becomes moving
   trucks, and where the "simulated" boundary is.
4. `backend/src/routes/plan.js` + `planService.js` — how the engine is wired to the store,
   and how assignments are written back onto orders.
5. `frontend/src/components/PlanBoard.jsx` + `LiveMap.jsx` — how the reasoning and the
   simulation surface in the UI.
6. `backend/src/middleware/auth.js` + `backend/src/routes/driver.js` — the scoping story.
7. `backend/src/services/inspectionService.js` + `rewardsService.js` — two small, testable
   rules engines, and where "blocks dispatch" and "no payment" are enforced.
8. `backend/src/lib/faq.js` + `services/chatEngine.js` — the whole chatbot in two readable
   files, with no model and no key.

---

## 13. Deployment (public demo)

Repository: **https://github.com/zehraoui-a-malek/orkestr**

The app is two deployables: an **Express API** and a **static Vite SPA**. The JSON store
means no database to provision, but it also means the API instance must own the file.

Deploy in this order: **API → frontend → close the CORS loop**. The frontend needs the API
URL at build time, and the API needs the frontend origin before it accepts browser calls.

### 13.1 Environment variables

| Where | Variable | Purpose |
|---|---|---|
| Backend | `JWT_SECRET` | Signing secret. **Set a long random value** in production; the fallback is intentionally named `do-not-use-in-production` |
| Backend | `CORS_ORIGIN` | Comma-separated allowed front-end origins, e.g. `https://orkestr.vercel.app`. Unset = localhost dev origins only |
| Backend | `PORT` | Provided by the host (Render/Railway) |
| Backend | `DATA_DIR` | Optional path to a mounted persistent disk; the store writes `db.json` there |
| Backend | `OSRM_BASE` | Optional self-hosted OSRM. Defaults to the public demo server |
| Frontend | `VITE_API_URL` | Absolute API base, e.g. `https://orkestr-api.onrender.com/api`. Unset = `/api` behind the Vite proxy |

Copy the examples:

```bash
cp backend/.env.example backend/.env      # local only; set the real values in the host
cp frontend/.env.example frontend/.env.local
```

Node does not load `.env` automatically here; the examples document the keys. On the host,
set them in the dashboard (Render → Environment, Vercel → Settings → Environment Variables).

### 13.2 Backend on Render (or Railway)

Fastest path: open **https://render.com/deploy?repo=https://github.com/zehraoui-a-malek/orkestr**
and approve the blueprint in `render.yaml`. It creates the web service with the build and
start commands already set.

Manual path:

1. Create a **Web Service** from the repository, root directory = repository root.
2. Build command: `npm install`
3. Start command: `npm start -w backend`
4. Health check path: `/api/health`
5. Environment: `JWT_SECRET`, `CORS_ORIGIN=https://<your-frontend>`, `NODE_ENV=production`.
6. Optional: attach a disk at `/var/data` and set `DATA_DIR=/var/data` so the fleet
   survives redeploys. Without a disk, the JSON store resets on every deploy/restart.

After the first deploy, confirm `https://<your-api-host>/api/health` returns
`{"ok":true,...}` before building the frontend.

### 13.3 Frontend on Vercel (or Netlify)

Fastest path: open
**https://vercel.com/new/clone?repository-url=https://github.com/zehraoui-a-malek/orkestr&root-directory=frontend**
and set `VITE_API_URL` when prompted.

Manual path:

1. Import the repository, **root directory = `frontend`**.
2. Framework preset: Vite. Build: `npm run build`. Output: `dist`.
3. Environment: `VITE_API_URL=https://<your-api-host>/api`.
4. Deploy, then put the resulting origin into the backend's `CORS_ORIGIN` and redeploy the API.

The SPA uses client-side routing, so a refresh on `/admin/orders` must return `index.html`.
That is already configured: `frontend/vercel.json` rewrites every path on Vercel, and
`frontend/public/_redirects` does the same on Netlify (Vite copies it into `dist`).

### 13.4 Public URLs

Live hosts for this deployment:

| Service | URL |
|---|---|
| Repository | <https://github.com/zehraoui-a-malek/orkestr> |
| Frontend | <https://orkestr-beta.vercel.app> |
| API | <https://orkestr-api.onrender.com/api> |
| Health | <https://orkestr-api.onrender.com/api/health> |

Demo accounts and password are in [section 2](#2-demo-accounts) and do not change in
production unless you reseed. The Render service auto-deploys on `main`; the JSON store is
ephemeral, so a redeploy reseeds the demo data and clears any generated plan.

**After any API redeploy**, sign in as `admin@orkestr.dz` and press **Create a plan** on the
dashboard (period 15–17 Dec in the seeded data). Live operations stays empty until a plan
exists, because positions are simulated from the plan, not from a stored GPS feed.

### 13.5 Caveats to state before demoing

- **Cold starts.** Free Render/Railway instances sleep. The first request after idling can
  take ~30 s; the SPA shows its skeletons while it waits.
- **Ephemeral JSON store.** Without a mounted disk, a redeploy or restart reseeds the curated
  demo dataset. That is acceptable for a pitch but not for real use.
- **SSE and proxies.** The live screen falls back to 4-second polling automatically if the
  SSE stream is buffered or refused; the badge says which mode is active.
- **Single instance.** The live hub and the store are in-process. Running two API instances
  would split the simulation and the JSON writes. Use one instance for the demo.

---

## 14. What would change for a real deployment

The demo is honest about being a demo. Going live is mostly about replacing the simulated
inputs, not rewriting the product:

| Demo | Real deployment |
|---|---|
| Positions replayed from the plan | **Telematics / driver-phone GPS** ingest (e.g. a mobile app or an ELD/telematics API), with an MQTT or WebSocket pipeline instead of a timer |
| Status log self-reported or written by the simulator | Same endpoint, fed by the driver app and/or vehicle signals; the compliance rules stay identical |
| OSRM public demo + wilaya centroids | A self-hosted OSRM/Valhalla instance with a real road graph and geocoded addresses |
| JSON file + in-memory live hub | PostgreSQL (or similar) + Redis pub/sub for SSE/WebSocket fan-out across API instances |
| One shared JWT secret | Per-user sessions, refresh rotation, short-lived stream tickets, rate limiting |
| No notifications | SMS/push/email for alerts, reassignments and new demo leads |
| Scripted speed / off-route events | Real telematics events from the driver app or a vehicle unit, with map-matching |
| Rule-based FAQ chatbot | An **LLM proxy** (Phase 4 future work) with retrieval over the same FAQ, a server-held key, and an automatic FAQ fallback when confidence is low |
| Informational reward tiers | An explicit payroll/bonus integration, with the legal and tax rules of the client |
| Launch pricing table | Prices validated by paid pilots and a simple cost model; then a real subscription/billing flow |
| Simulated demo clock | Real wall clock; scheduling stays day-granular, and the same engine runs on real `now` |

The engine, the compliance rules and the issue workflow are already separated from the
storage and transport, so those swaps do not change their contracts.
