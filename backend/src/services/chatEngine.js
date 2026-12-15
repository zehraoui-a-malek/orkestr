/**
 * Rule-based FAQ engine.
 *
 * No model, no network, no key. It normalises the question (lower-case, no
 * accents, no punctuation), matches keywords from `lib/faq.js`, and returns
 * the highest-scoring entry. Longer phrases outrank single words.
 *
 * This is intentionally boring: for a student MVP a deterministic FAQ that
 * cannot hallucinate a price is more useful than a paid LLM call. The README
 * records the LLM proxy as future work.
 */
import { DEFAULT_QUICK_REPLIES, FAQ } from "../lib/faq.js";

export const CHAT_ENGINE = "rules-v1";

export function normalize(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Score one FAQ entry against a normalised question. */
function scoreEntry(entry, question) {
  let score = 0;
  const matched = [];

  for (const keyword of entry.keywords) {
    const needle = normalize(keyword);
    if (!needle) continue;
    // Whole-word/phrase match, so "da" does not match "dans".
    const pattern = new RegExp(`(^| )${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}( |$)`);
    if (!pattern.test(question)) continue;
    const words = needle.split(" ").length;
    score += words * 2 + Math.min(needle.length, 12) / 4;
    matched.push(keyword);
  }

  return { score, matched };
}

const GREETINGS = ["bonjour", "salut", "hello", "bonsoir", "hi", "coucou"];
const THANKS = ["merci", "thanks", "thank you", "ok merci"];

/**
 * @param {string} message
 * @returns {{
 *   engine: string, llm: boolean, intent: string,
 *   answer: string, quickReplies: string[],
 *   matched: string[], confidence: "high"|"medium"|"none"
 * }}
 */
export function answerQuestion(message) {
  const question = normalize(message);
  const base = { engine: CHAT_ENGINE, llm: false };

  if (!question) {
    return {
      ...base,
      intent: "empty",
      confidence: "none",
      answer:
        "Posez-moi une question sur les tarifs, le suivi, la conformité, les inspections ou les récompenses. " +
        "Je réponds à partir d'une base de réponses écrites, sans IA générative.",
      quickReplies: DEFAULT_QUICK_REPLIES,
      matched: [],
    };
  }

  if (GREETINGS.some((word) => question === word || question.startsWith(`${word} `))) {
    return {
      ...base,
      intent: "greeting",
      confidence: "high",
      answer:
        "Bonjour. Je peux expliquer les tarifs de lancement, le fonctionnement du suivi (simulé), " +
        "les règles de conformité, les inspections ou les récompenses. Que voulez-vous savoir ?",
      quickReplies: DEFAULT_QUICK_REPLIES,
      matched: ["greeting"],
    };
  }

  if (THANKS.some((word) => question === word || question.startsWith(`${word} `))) {
    return {
      ...base,
      intent: "thanks",
      confidence: "high",
      answer:
        "Avec plaisir. Si vous voulez voir l'application en action, utilisez « Demander une démo » : " +
        "la demande est enregistrée et l'équipe vous recontacte.",
      quickReplies: ["Demander une démo", "Voir les tarifs"],
      matched: ["thanks"],
    };
  }

  const ranked = FAQ.map((entry) => ({ entry, ...scoreEntry(entry, question) })).sort(
    (a, b) => b.score - a.score
  );
  const best = ranked[0];

  if (!best || best.score < 3) {
    return {
      ...base,
      intent: "fallback",
      confidence: "none",
      answer:
        "Je n'ai pas de réponse fiable à cette question dans ma base actuelle. Le plus simple est de " +
        "demander une démo : le formulaire est enregistré dans l'application et l'équipe pourra répondre " +
        "précisément à votre cas.",
      quickReplies: ["Demander une démo", "Voir les tarifs", "Quelles fonctionnalités ?"],
      matched: [],
    };
  }

  // The ranked entry is the answer. (No intent override: the UI sends the
  // quick-reply label as text, which the keyword matcher already handles.)
  const entry = best.entry;

  return {
    ...base,
    intent: entry.id,
    confidence: best.score >= 6 ? "high" : "medium",
    answer: entry.answer,
    quickReplies: entry.quickReplies?.length ? entry.quickReplies : DEFAULT_QUICK_REPLIES,
    matched: best.matched,
  };
}
