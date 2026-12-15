/**
 * JWT authentication + role guards.
 *
 * Demo-grade on purpose: one shared secret, a long-lived access token, no
 * refresh rotation. The README says so explicitly. What we DO enforce properly
 * is authorisation: a driver's token can only ever reach their own records,
 * and that check happens here / in the routes, never in the UI.
 */
import jwt from "jsonwebtoken";

export const JWT_SECRET = process.env.JWT_SECRET || "orkestr-dev-secret-do-not-use-in-production";
export const TOKEN_TTL = "8h";

export function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      name: user.name,
      email: user.email,
      driverId: user.driverId ?? null,
    },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

/** Reject requests without a valid bearer token. */
export function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Missing bearer token" });
  }
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/**
 * Auth for Server-Sent Events.
 *
 * `EventSource` cannot set request headers, so the token may also arrive as a
 * query parameter. That is a real trade-off — query strings end up in server
 * logs — and it is why the token is still short-lived and why this variant is
 * only wired to the read-only live stream.
 */
export function authenticateStream(req, res, next) {
  const header = req.headers.authorization || "";
  const [, headerToken] = header.split(" ");
  const token = headerToken || req.query.token;

  if (!token) return res.status(401).json({ error: "Missing stream token" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    return next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/** Allow only the listed roles. Must run after `authenticate`. */export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: "Not authenticated" });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        error: `Forbidden: requires role ${roles.join(" or ")}`,
      });
    }
    return next();
  };
}

/**
 * Drivers may only act on their own record. Admins and dispatchers pass
 * through untouched.
 */
export function assertOwnDriver(req, driverId) {
  if (req.user.role !== "driver") return true;
  return req.user.driverId === driverId;
}
