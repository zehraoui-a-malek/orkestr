/**
 * Rule-based chat widget and demo-request form.
 *
 * The widget is available on the landing page and inside the app. It is NOT an
 * LLM: every answer comes from `backend/src/lib/faq.js` via a deterministic
 * keyword engine. The UI says "règles, pas IA" so nobody mistakes it for one.
 *
 * The demo form stores a lead in the JSON file. It does not send email, does
 * not book a meeting automatically and does not take payment.
 */
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { api } from "../lib/api.js";
import {
  ArrowRightIcon,
  CheckIcon,
  InfoIcon,
  MessageCircleIcon,
  SendIcon,
  XIcon,
} from "./icons.jsx";
import { Badge, Button, Field, Modal, Spinner, useToast } from "./ui.jsx";

const WELCOME =
  "Bonjour. Je suis l'assistant Orkestr. Je réponds à partir de réponses écrites à la main — " +
  "pas d'IA générative. Posez une question sur les tarifs, le suivi, la conformité, les inspections " +
  "ou les récompenses.";

const INITIAL_QUICK_REPLIES = [
  "Voir les tarifs",
  "Comment fonctionne le suivi ?",
  "Les règles de conformité",
  "Demander une démo",
];

/* ---------------------------------------------------------------- demo form */

export function DemoRequestModal({ open, onClose, source = "landing" }) {
  const toast = useToast();
  const [form, setForm] = useState({
    name: "",
    company: "",
    email: "",
    phone: "",
    fleetSize: 5,
    message: "",
    website: "",
  });
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!open) return;
    setStatus("idle");
    setResult(null);
    setForm({
      name: "",
      company: "",
      email: "",
      phone: "",
      fleetSize: 5,
      message: "",
      website: "",
    });
  }, [open]);

  const submit = async () => {
    if (status === "sending") return;
    if (!form.name.trim() || !form.company.trim()) {
      toast.error("Le nom et la société sont obligatoires.");
      return;
    }
    if (!form.email.trim() && !form.phone.trim()) {
      toast.error("Ajoutez un email ou un téléphone pour être recontacté.");
      return;
    }

    setStatus("sending");
    try {
      const response = await api.submitLead({ ...form, source });
      setResult(response);
      setStatus("success");
    } catch (err) {
      setStatus("idle");
      toast.error(err.message);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Demander une démo"
      subtitle="20 minutes, sans engagement. La demande est enregistrée dans l'application."
      width="max-w-xl"
      footer={
        status === "success" ? (
          <Button onClick={onClose}>Fermer</Button>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={status === "sending"}>
              Annuler
            </Button>
            <Button onClick={submit} disabled={status === "sending"}>
              <SendIcon className="h-4 w-4" />
              {status === "sending" ? "Envoi…" : "Envoyer la demande"}
            </Button>
          </>
        )
      }
    >
      {status === "success" ? (
        <div className="space-y-3 py-2 text-center">
          <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
            <CheckIcon className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Demande enregistrée{result?.id ? ` · ${result.id}` : ""}
          </p>
          <p className="mx-auto max-w-sm text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            L'équipe peut maintenant la consulter dans l'application. Aucun email automatique n'est
            envoyé et aucun paiement n'est demandé.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Votre nom *">
              <input
                className="input"
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Amine Bensalem"
              />
            </Field>
            <Field label="Société *">
              <input
                className="input"
                autoComplete="organization"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="Transports Sahel"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Email" hint="Email ou téléphone, au choix.">
              <input
                type="email"
                className="input"
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="amine@sahel.dz"
              />
            </Field>
            <Field label="Téléphone">
              <input
                type="tel"
                className="input"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+213 661 00 00 00"
              />
            </Field>
          </div>

          <div className="grid gap-3 sm:grid-cols-[140px,1fr]">
            <Field label="Chauffeurs">
              <input
                type="number"
                min="0"
                max="10000"
                className="input"
                value={form.fleetSize}
                onChange={(e) => setForm({ ...form, fleetSize: e.target.value })}
              />
            </Field>
            <Field label="Contexte (optionnel)">
              <textarea
                className="input min-h-[72px] resize-y"
                value={form.message}
                onChange={(e) => setForm({ ...form, message: e.target.value })}
                maxLength={1000}
                placeholder="Flotte de 12 camions, planning encore fait sur papier…"
              />
            </Field>
          </div>

          {/* Honeypot: hidden from humans and screen readers. */}
          <div className="absolute -left-[9999px] top-auto h-px w-px overflow-hidden" aria-hidden="true">
            <label>
              Site web
              <input
                tabIndex={-1}
                autoComplete="off"
                value={form.website}
                onChange={(e) => setForm({ ...form, website: e.target.value })}
              />
            </label>
          </div>

          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            <InfoIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Démo étudiante : la demande est écrite dans le fichier JSON local. Aucun email n'est
            envoyé, aucun rendez-vous n'est créé et aucun paiement n'est traité.
          </p>
        </div>
      )}
    </Modal>
  );
}

/* ------------------------------------------------------------------- widget */

export default function ChatWidget({ onRequestDemo }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([{ role: "bot", text: WELCOME }]);
  const [quickReplies, setQuickReplies] = useState(INITIAL_QUICK_REPLIES);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    const openFromPage = () => setOpen(true);
    window.addEventListener("orkestr:open-chat", openFromPage);
    return () => window.removeEventListener("orkestr:open-chat", openFromPage);
  }, []);

  useEffect(() => {
    if (!open) return;
    const node = scrollRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [open, messages, sending]);

  const send = async (raw) => {
    const text = String(raw || "").trim();
    if (!text || sending) return;

    if (/d[ée]mo/i.test(text) && onRequestDemo) {
      setMessages((current) => [
        ...current,
        { role: "user", text },
        {
          role: "bot",
          text:
            "Très bien — j'ouvre le formulaire de démo. Il enregistre la demande dans l'application ; " +
            "aucun email n'est envoyé automatiquement.",
        },
      ]);
      onRequestDemo();
      return;
    }

    setInput("");
    setSending(true);
    setMessages((current) => [...current, { role: "user", text }]);

    try {
      const reply = await api.chat(text);
      setMessages((current) => [...current, { role: "bot", text: reply.answer }]);
      setQuickReplies(reply.quickReplies?.length ? reply.quickReplies : []);
    } catch (err) {
      setMessages((current) => [
        ...current,
        {
          role: "bot",
          text:
            "Je n'arrive pas à joindre le service de questions. Vous pouvez réessayer, ou demander " +
            `une démo. (${err.message})`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end">
        <AnimatePresence>
          {open && (
            <motion.div
              key="panel"
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.18, ease: "easeOut" }}
              className="mb-3 flex h-[30rem] w-[min(22rem,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-edge-light bg-white shadow-lift dark:border-edge-dark dark:bg-surface-dark-raised"
              role="dialog"
              aria-label="Assistant Orkestr"
            >
              <div className="flex items-start justify-between gap-2 border-b border-edge-light px-4 py-3 dark:border-edge-dark">
                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-50">
                    Assistant Orkestr
                  </p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-500" />
                    Règles, pas IA générative
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
                  aria-label="Fermer l'assistant"
                >
                  <XIcon className="h-4 w-4" />
                </button>
              </div>

              <div
                ref={scrollRef}
                className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-surface-light/60 px-3 py-3 dark:bg-surface-dark/40"
              >
                {messages.map((message, index) => (
                  <div
                    key={`${message.role}-${index}`}
                    className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] whitespace-pre-line rounded-2xl px-3 py-2 text-[11px] leading-relaxed ${
                        message.role === "user"
                          ? "rounded-br-md bg-brand-600 text-white"
                          : "rounded-bl-md border border-edge-light bg-white text-slate-700 shadow-sm dark:border-edge-dark dark:bg-surface-dark-raised dark:text-slate-200"
                      }`}
                    >
                      {message.text}
                    </div>
                  </div>
                ))}
                {sending && (
                  <div className="flex justify-start">
                    <div className="flex items-center gap-2 rounded-2xl rounded-bl-md border border-edge-light bg-white px-3 py-2 text-[11px] text-slate-500 shadow-sm dark:border-edge-dark dark:bg-surface-dark-raised dark:text-slate-400">
                      <Spinner className="h-3 w-3" /> Recherche dans la FAQ…
                    </div>
                  </div>
                )}
              </div>

              {quickReplies.length > 0 && !sending && (
                <div className="flex flex-wrap gap-1.5 border-t border-edge-light px-3 py-2 dark:border-edge-dark">
                  {quickReplies.slice(0, 4).map((reply) => (
                    <button
                      key={reply}
                      type="button"
                      onClick={() => send(reply)}
                      className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-[10px] font-semibold text-brand-700 transition hover:bg-brand-100 dark:border-brand-900 dark:bg-brand-950/60 dark:text-brand-300 dark:hover:bg-brand-900/60"
                    >
                      {reply}
                    </button>
                  ))}
                </div>
              )}

              <form
                className="flex items-center gap-2 border-t border-edge-light px-3 py-2.5 dark:border-edge-dark"
                onSubmit={(event) => {
                  event.preventDefault();
                  send(input);
                }}
              >
                <input
                  className="h-9 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20 dark:border-slate-700 dark:bg-surface-dark dark:text-slate-100"
                  placeholder="Votre question…"
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  aria-label="Votre question"
                />
                <Button type="submit" size="icon" disabled={sending || !input.trim()} aria-label="Envoyer">
                  <SendIcon className="h-4 w-4" />
                </Button>
              </form>
            </motion.div>
          )}
        </AnimatePresence>

        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="group flex h-12 items-center gap-2 rounded-full bg-brand-600 px-4 text-sm font-semibold text-white shadow-lift transition hover:bg-brand-700"
          aria-expanded={open}
          aria-label={open ? "Fermer l'assistant" : "Ouvrir l'assistant"}
        >
          {open ? <XIcon className="h-5 w-5" /> : <MessageCircleIcon className="h-5 w-5" />}
          <span className="hidden sm:inline">{open ? "Fermer" : "Une question ?"}</span>
        </button>
      </div>
    </>
  );
}

/** Small promo block used on the landing page next to the pricing section. */
export function ChatTeaser({ onOpen }) {
  return (
    <div className="rounded-2xl border border-edge-light bg-white p-5 shadow-soft dark:border-edge-dark dark:bg-surface-dark-raised">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
          <MessageCircleIcon className="h-5 w-5" />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-bold text-slate-900 dark:text-slate-50">Une question ?</p>
            <Badge tone="neutral">règles, pas IA</Badge>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Tarifs, suivi simulé, conformité, inspections, récompenses. L'assistant répond à partir
            d'une base écrite à la main et propose une démo si la réponse manque.
          </p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-3"
            onClick={() => {
              if (onOpen) onOpen();
              else window.dispatchEvent(new Event("orkestr:open-chat"));
            }}
          >
            Ouvrir l'assistant <ArrowRightIcon className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
