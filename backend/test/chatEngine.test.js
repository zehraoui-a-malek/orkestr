import test from "node:test";
import assert from "node:assert/strict";

import { answerQuestion, normalize, CHAT_ENGINE } from "../src/services/chatEngine.js";

test("normalize lower-cases and strips French accents", () => {
  assert.equal(normalize("Combien ça coûte ?"), "combien ca coute");
});

test("pricing questions return the launch pricing and the caveat", () => {
  const reply = answerQuestion("Combien ça coûte pour 15 chauffeurs ?");
  assert.equal(reply.intent, "pricing");
  assert.equal(reply.llm, false);
  assert.equal(reply.engine, CHAT_ENGINE);
  assert.match(reply.answer, /9 900 DA/);
  assert.match(reply.answer, /2 500 DA\/chauffeur/);
  assert.match(reply.answer, /hypothèse de lancement/);
});

test("the GPS answer says the positions are simulated", () => {
  const reply = answerQuestion("Est-ce que le suivi GPS est en temps réel ?");
  assert.equal(reply.intent, "gps");
  assert.match(reply.answer, /simul/i);
  assert.match(reply.answer, /ni boîtier GPS/i);
});

test("compliance keywords reach the rule list, including the soft reminder", () => {
  const reply = answerQuestion("Quelles règles de conformité sur la nuit et le repos ?");
  assert.equal(reply.intent, "compliance");
  assert.match(reply.answer, /19h45/);
  assert.match(reply.answer, /scriptés/i);
});

test("rewards explain the informational boundary", () => {
  const reply = answerQuestion("Comment gagner des étoiles et une prime ?");
  assert.equal(reply.intent, "rewards");
  assert.match(reply.answer, /5 étoiles/);
  assert.match(reply.answer, /aucun paiement/i);
});

test("an unknown question falls back to the demo form", () => {
  const reply = answerQuestion("Pouvez-vous réparer mon lave-vaisselle ?");
  assert.equal(reply.intent, "fallback");
  assert.equal(reply.confidence, "none");
  assert.match(reply.answer, /demander une démo/i);
});

test("a greeting gets the short menu, not a made-up answer", () => {
  const reply = answerQuestion("Bonjour");
  assert.equal(reply.intent, "greeting");
  assert.ok(reply.quickReplies.length >= 3);
});

test("quick-reply labels are answerable as normal text", () => {
  assert.equal(answerQuestion("Voir les tarifs").intent, "pricing");
  assert.equal(answerQuestion("Les règles de conformité").intent, "compliance");
  assert.equal(answerQuestion("Comment fonctionne le suivi ?").intent, "gps");
});
