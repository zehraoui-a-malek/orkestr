/** Auth routes: login and "who am I". */
import { Router } from "express";
import bcrypt from "bcryptjs";
import { read } from "../store.js";
import { signToken, authenticate } from "../middleware/auth.js";

const router = Router();

/**
 * POST /api/auth/login
 * body: { email, password }
 * → { token, role, name, email, driverId }
 */
router.post("/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  const data = await read();
  const user = data.users.find(
    (u) => u.email.toLowerCase() === String(email).toLowerCase().trim()
  );

  // Same message for "unknown user" and "wrong password" — no account probing.
  if (!user) return res.status(401).json({ error: "Invalid credentials" });
  if (user.active === false) {
    return res.status(403).json({ error: "This account has been deactivated" });
  }

  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: "Invalid credentials" });

  return res.json({
    token: signToken(user),
    role: user.role,
    name: user.name,
    email: user.email,
    driverId: user.driverId ?? null,
  });
});

/** GET /api/auth/me — used by the SPA on reload to refresh the session. */
router.get("/me", authenticate, async (req, res) => {
  const data = await read();
  const user = data.users.find((u) => u.id === req.user.sub);
  if (!user || user.active === false) {
    return res.status(401).json({ error: "Account no longer active" });
  }
  return res.json({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    driverId: user.driverId ?? null,
  });
});

export default router;
