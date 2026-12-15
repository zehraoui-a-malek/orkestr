/**
 * Tiny API client.
 *
 * - Attaches the JWT from localStorage to every request.
 * - Turns non-2xx responses into thrown Errors carrying the server message,
 *   so pages can just `try { ... } catch (e) { toast(e.message) }`.
 * - Broadcasts a 401 so the auth context can log the user out once.
 */

const BASE = import.meta.env.VITE_API_URL || "/api";
export const API_BASE = BASE;
const SESSION_KEY = "orkestr.session";

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(session) {
  if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  else localStorage.removeItem(SESSION_KEY);
}

async function request(path, { method = "GET", body, auth = true } = {}) {
  const session = getSession();
  const headers = { "Content-Type": "application/json" };
  if (auth && session?.token) headers.Authorization = `Bearer ${session.token}`;

  const response = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const text = await response.text();
  const data = text ? JSON.parse(text) : null;

  if (!response.ok) {
    if (response.status === 401 && auth) {
      window.dispatchEvent(new CustomEvent("orkestr:unauthorized"));
    }
    const error = new Error(data?.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export const api = {
  /* auth */
  login: (email, password) =>
    request("/auth/login", { method: "POST", body: { email, password }, auth: false }),
  me: () => request("/auth/me"),

  /* dashboard */
  stats: () => request("/stats"),

  /* orders */
  orders: (query = "") => request(`/orders${query}`),
  myOrders: () => request("/orders/mine"),
  createOrder: (order) => request("/orders", { method: "POST", body: order }),
  updateOrder: (id, order) => request(`/orders/${id}`, { method: "PUT", body: order }),
  deleteOrder: (id) => request(`/orders/${id}`, { method: "DELETE" }),
  setOrderStatus: (id, status) =>
    request(`/orders/${id}/status`, { method: "PUT", body: { status } }),

  /* drivers */
  drivers: () => request("/drivers"),
  createDriver: (driver) => request("/drivers", { method: "POST", body: driver }),
  updateDriver: (id, driver) => request(`/drivers/${id}`, { method: "PUT", body: driver }),
  deleteDriver: (id) => request(`/drivers/${id}`, { method: "DELETE" }),

  /* vehicles */
  vehicles: () => request("/vehicles"),
  createVehicle: (vehicle) => request("/vehicles", { method: "POST", body: vehicle }),
  updateVehicle: (id, vehicle) => request(`/vehicles/${id}`, { method: "PUT", body: vehicle }),
  deleteVehicle: (id) => request(`/vehicles/${id}`, { method: "DELETE" }),

  /* users */
  users: () => request("/users"),
  createUser: (user) => request("/users", { method: "POST", body: user }),
  updateUser: (id, user) => request(`/users/${id}`, { method: "PUT", body: user }),
  deleteUser: (id) => request(`/users/${id}`, { method: "DELETE" }),

  /* plan */
  currentPlan: () => request("/plan/current"),
  generatePlan: (periodStart, periodEnd) =>
    request("/plan/generate", { method: "POST", body: { periodStart, periodEnd } }),
  timeModel: () => request("/plan/time-model"),

  /* settings */
  settings: () => request("/settings"),
  saveSettings: (weights) => request("/settings", { method: "PUT", body: { weights } }),

  /* driver self-service */
  driverSummary: () => request("/driver/summary"),
  setAvailability: (date, available) =>
    request("/driver/availability", { method: "POST", body: { date, available } }),
  setDriverStatus: (status) =>
    request("/driver/status", { method: "POST", body: { status } }),
  driverStatusLog: () => request("/driver/status-log"),
  driverStatusLogById: (id) => request(`/drivers/${id}/status-log`),

  /* live operations */
  liveState: () => request("/live/state"),
  liveConfig: () => request("/live/config"),
  setLiveConfig: (patch) => request("/live/config", { method: "PUT", body: patch }),

  /* compliance alerts */
  alerts: (query = "") => request(`/alerts${query}`),
  alertRules: () => request("/alerts/rules"),
  resolveAlert: (id, resolved = true) =>
    request(`/alerts/${id}/resolve`, { method: "PUT", body: { resolved } }),

  /* issues */
  issues: (query = "") => request(`/issues${query}`),
  reportIssue: (issue) => request("/issues", { method: "POST", body: issue }),
  acknowledgeIssue: (id) => request(`/issues/${id}/acknowledge`, { method: "PUT" }),
  reassignIssue: (id, newDriverId) =>
    request(`/issues/${id}/reassign`, { method: "POST", body: { newDriverId } }),

  /* vehicle inspections */
  inspections: (vehicleId) =>
    request(`/inspections${vehicleId ? `?vehicleId=${encodeURIComponent(vehicleId)}` : ""}`),
  inspectionSummary: () => request("/inspections/summary"),
  vehicleInspection: (vehicleId) => request(`/inspections/vehicles/${vehicleId}`),
  createInspection: (inspection) =>
    request("/inspections", { method: "POST", body: inspection }),

  /* ratings & rewards */
  rewardsSummary: (month) => request(`/rewards/summary${month ? `?month=${month}` : ""}`),
  myRewards: () => request("/rewards/me"),
  rewardRules: () => request("/rewards/rules"),
  createRewardRule: (rule) => request("/rewards/rules", { method: "POST", body: rule }),
  updateRewardRule: (id, rule) =>
    request(`/rewards/rules/${id}`, { method: "PUT", body: rule }),
  deleteRewardRule: (id) => request(`/rewards/rules/${id}`, { method: "DELETE" }),
  rebuildRewards: () => request("/rewards/rebuild", { method: "POST" }),

  /* transport providers */
  providers: () => request("/providers"),
  createProvider: (provider) => request("/providers", { method: "POST", body: provider }),
  updateProvider: (id, provider) =>
    request(`/providers/${id}`, { method: "PUT", body: provider }),
  deleteProvider: (id) => request(`/providers/${id}`, { method: "DELETE" }),

  /* public FAQ chatbot & demo leads (no auth) */
  chat: (message) => request("/chat", { method: "POST", body: { message }, auth: false }),
  chatFaq: () => request("/chat/faq", { auth: false }),
  submitLead: (lead) => request("/leads", { method: "POST", body: lead, auth: false }),
  leads: () => request("/leads"),

  /* demo */
  seedDemo: (horizon) => request("/demo/seed", { method: "POST", body: { horizon } }),
  resetDemo: () => request("/demo/reset", { method: "POST" }),
};
