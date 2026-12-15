/**
 * Public endpoints: FAQ chatbot and demo-lead capture.
 *
 * These are the only routes in the app that do not require a JWT, because the
 * landing page is public. They are deliberately small:
 *
 *   POST /api/chat   → deterministic FAQ answer (no LLM, no key)
 *   POST /api/leads  → store a demo request in the JSON file
 *
 * No email is sent and no checkout exists. A lead is a row the team can read
 * later; the landing page says so.
 */
import { Router } from "express";
import { read, update } from "../store.js";
import { authenticate, requireRole } from "../middleware/auth.js";
import { answerQuestion } from "../services/chatEngine.js";
import { DEFAULT_QUICK_REPLIES, FAQ } from "../lib/faq.js";

const router = Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE = /^[+0-9 ().-]{6,30}$/;

/* ------------------------------------------------------------------- chat */

router.get("/chat/faq", (req, res) => {
  res.json({
    engine: "rules-v1",
    llm: false,
    quickReplies: DEFAULT_QUICK_REPLIES,
    questions: FAQ.map((entry) => ({ id: entry.id, question: entry.question })),
  });
});

router.post("/chat", (req, res) => {
  const message = String(req.body?.message || "").slice(0, 600);
  if (!message.trim()) {
    return res.status(400).json({ error: "message is required" });
  }
  res.json(answerQuestion(message));
});

/* ------------------------------------------------------------------ leads */

router.post("/leads", async (req, res) => {
  const body = req.body || {};

  // Honeypot: real users never fill a hidden "website" field. Pretend success
  // so a bot does not learn that it was rejected.
  if (String(body.website || "").trim()) {
    return res.status(201).json({ ok: true, id: null });
  }

  const name = String(body.name || "").trim();
  const company = String(body.company || "").trim();
  const email = String(body.email || "").trim();
  const phone = String(body.phone || "").trim();
  const fleetSize = Number(body.fleetSize || 0);
  const message = String(body.message || "").trim().slice(0, 1000);

  const errors = [];
  if (name.length < 2 || name.length > 80) errors.push("name must be 2–80 characters");
  if (company.length < 1 || company.length > 120) errors.push("company is required");
  if (!email && !phone) errors.push("an email or a phone number is required");
  if (email && !EMAIL.test(email)) errors.push("email is not valid");
  if (phone && !PHONE.test(phone)) errors.push("phone is not valid");
  if (body.fleetSize !== undefined && (!Number.isFinite(fleetSize) || fleetSize < 0 || fleetSize > 10000)) {
    errors.push("fleetSize must be between 0 and 10 000");
  }
  if (errors.length) return res.status(400).json({ error: errors.join("; ") });

  const lead = await update((data) => {
    data.leads = data.leads || [];
    const record = {
      id: `lead-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      company,
      email: email || null,
      phone: phone || null,
      fleetSize: Number.isFinite(fleetSize) ? fleetSize : 0,
      message,
      source: ["landing", "in-app"].includes(body.source) ? body.source : "landing",
      status: "new",
      createdAt: new Date().toISOString(),
    };
    data.leads.push(record);
    return record;
  });

  res.status(201).json({ ok: true, id: lead.id, receivedAt: lead.createdAt });
});

/** Admins may review captured demo requests. No mutation endpoint yet. */
router.get("/leads", authenticate, requireRole("admin"), async (req, res) => {
  const data = await read();
  const leads = [...(data.leads || [])].sort((a, b) =>
    String(b.createdAt).localeCompare(String(a.createdAt))
  );
  res.json({ count: leads.length, leads });
});

export default router;
