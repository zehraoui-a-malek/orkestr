/**
 * User management (admin only).
 * Password hashes never leave this file.
 */
import { Router } from "express";
import bcrypt from "bcryptjs";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(authenticate, requireRole("admin"));

const ROLES = ["admin", "dispatcher", "driver"];

/** Strip secrets before sending a user to the client. */
function publicUser(user) {
  const { passwordHash, ...rest } = user;
  return rest;
}

router.get("/", async (req, res) => {
  const data = await read();
  res.json(data.users.map(publicUser));
});

router.post("/", async (req, res) => {
  const { name, email, password, role, driverId } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email and password are required" });
  }
  if (!ROLES.includes(role)) {
    return res.status(400).json({ error: "role must be admin, dispatcher or driver" });
  }
  if (String(password).length < 6) {
    return res.status(400).json({ error: "password must be at least 6 characters" });
  }

  const data = await read();
  if (data.users.some((u) => u.email.toLowerCase() === String(email).toLowerCase())) {
    return res.status(409).json({ error: "An account with this email already exists" });
  }
  if (role === "driver" && !data.drivers.some((d) => d.id === driverId)) {
    return res.status(400).json({ error: "driverId must reference an existing driver" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await update((db) => {
    const record = {
      id: `usr-${Date.now().toString(36)}`,
      name: String(name).trim(),
      email: String(email).toLowerCase().trim(),
      passwordHash,
      role,
      driverId: role === "driver" ? driverId : null,
      active: true,
    };
    db.users.push(record);
    touch(db);
    return record;
  });

  res.status(201).json(publicUser(user));
});

router.put("/:id", async (req, res) => {
  const { name, email, password, role, driverId, active } = req.body || {};
  const data = await read();

  if (email) {
    const clash = data.users.find(
      (u) => u.id !== req.params.id && u.email.toLowerCase() === String(email).toLowerCase()
    );
    if (clash) return res.status(409).json({ error: "An account with this email already exists" });
  }
  if (role && !ROLES.includes(role)) {
    return res.status(400).json({ error: "role must be admin, dispatcher or driver" });
  }

  const passwordHash = password ? await bcrypt.hash(password, 10) : null;

  const result = await update((db) => {
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) return { error: "User not found", status: 404 };

    if (name !== undefined) user.name = String(name).trim();
    if (email !== undefined) user.email = String(email).toLowerCase().trim();
    if (role !== undefined) user.role = role;
    if (driverId !== undefined) user.driverId = role === "driver" || user.role === "driver" ? driverId : null;
    if (active !== undefined) user.active = Boolean(active);
    if (passwordHash) user.passwordHash = passwordHash;

    // Keep driverId consistent with the role.
    if (user.role !== "driver") user.driverId = null;

    touch(db);
    return { user };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json(publicUser(result.user));
});

router.delete("/:id", async (req, res) => {
  const result = await update((db) => {
    const index = db.users.findIndex((u) => u.id === req.params.id);
    if (index === -1) return { error: "User not found", status: 404 };

    // Never delete the last active admin — it would lock the demo out.
    const user = db.users[index];
    if (user.role === "admin") {
      const admins = db.users.filter((u) => u.role === "admin" && u.active !== false);
      if (admins.length <= 1) {
        return { error: "Cannot delete the last active admin account", status: 409 };
      }
    }
    db.users.splice(index, 1);
    touch(db);
    return { ok: true };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true });
});

export default router;
