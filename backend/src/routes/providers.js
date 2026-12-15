/**
 * Transport providers.
 *
 * A provider supplies both trucks and drivers. Reading the list is open to
 * dispatchers (they need it when choosing a replacement); writing is admin only.
 */
import { Router } from "express";
import { read, update, touch } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";

const router = Router();
router.use(authenticate);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validate(body, { partial = false } = {}) {
  const errors = [];
  if (!partial || body.name !== undefined) {
    if (!body.name || !String(body.name).trim()) errors.push("name is required");
  }
  if (body.contactEmail !== undefined && body.contactEmail !== "") {
    if (!EMAIL.test(String(body.contactEmail))) errors.push("contactEmail is not a valid email");
  }
  return errors;
}

/** Attach the drivers employed by each provider (the UI shows the count). */
function withDrivers(provider, drivers) {
  const own = drivers.filter((d) => d.providerId === provider.id);
  return { ...provider, driverCount: own.length, driverIds: own.map((d) => d.id) };
}

router.get("/", requireRole("admin", "dispatcher"), async (req, res) => {
  const data = await read();
  res.json((data.providers || []).map((p) => withDrivers(p, data.drivers)));
});

router.post("/", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const errors = validate(body);
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const provider = await update((data) => {
    data.providers = data.providers || [];
    const record = {
      id: `prv-${Date.now().toString(36)}`,
      name: String(body.name).trim(),
      contactName: String(body.contactName || "").trim(),
      contactPhone: String(body.contactPhone || "").trim(),
      contactEmail: String(body.contactEmail || "").trim(),
    };
    data.providers.push(record);
    touch(data);
    return record;
  });

  res.status(201).json(provider);
});

router.put("/:id", requireRole("admin"), async (req, res) => {
  const body = req.body || {};
  const errors = validate(body, { partial: true });
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const result = await update((data) => {
    const provider = (data.providers || []).find((p) => p.id === req.params.id);
    if (!provider) return { error: "Provider not found", status: 404 };

    for (const field of ["name", "contactName", "contactPhone", "contactEmail"]) {
      if (body[field] !== undefined) provider[field] = String(body[field]).trim();
    }
    touch(data);
    return { provider };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  const data = await read();
  res.json(withDrivers(result.provider, data.drivers));
});

router.delete("/:id", requireRole("admin"), async (req, res) => {
  const result = await update((data) => {
    const index = (data.providers || []).findIndex((p) => p.id === req.params.id);
    if (index === -1) return { error: "Provider not found", status: 404 };

    // Refuse to orphan drivers: the relationship is contractual, so the admin
    // has to move them first. Silently unlinking would hide the problem.
    const employed = data.drivers.filter((d) => d.providerId === req.params.id);
    if (employed.length > 0) {
      return {
        error: `Cannot delete: ${employed.length} driver(s) still belong to this provider`,
        status: 409,
      };
    }

    data.providers.splice(index, 1);
    touch(data);
    return { ok: true };
  });

  if (result.error) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true });
});

export default router;
