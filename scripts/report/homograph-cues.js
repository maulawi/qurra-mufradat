#!/usr/bin/env node
"use strict";
// HISTORICAL: this script produced a frozen batch 1 record. It reads the frozen queue snapshot (data/qurra/review/history/batch1/).
// The record is protected by data/qurra/review/history/batch1/MANIFEST.json and is no longer part of `npm run check`. Corrections are in the errata.
// Re-running it would overwrite the frozen record; do not, unless you also update the manifest on purpose (history-manifest.js --write).
/* Structural cues around the homograph spellings of lexical review batch 1 (READ-ONLY).

   For each token of the eleven context-dependent spellings in the first batch of data/qurra/review/lexical-review-queue.json,
   record the neighbouring tokens (surface and current stem lemma) and one STRUCTURAL cue that tells a reviewer where to look
   first. A cue is not a reading: it never assigns a lemma, never overrides the default, and is not written into the analysis
   layer. Whether a cue really decides the reading in a verse is a question for the reviewer.

   Usage: node scripts/report/homograph-cues.js          writes data/qurra/review/lexical-review-batch1-homograph-cues.json
          node scripts/report/homograph-cues.js --check  fails if that file is stale */
const fs = require("fs");
const path = require("path");
const { loadDataset } = require("../lib/load-data");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "data", "qurra", "review", "lexical-review-batch1-homograph-cues.json");
const ds = loadDataset(ROOT);
const queue = JSON.parse(fs.readFileSync(path.join(ROOT, "data/qurra/review/history/batch1/lexical-review-queue.json"), "utf8"));
const batch = queue.items.filter(i => i.batch === 1 && i.kind === "context_dependent_spelling");

const formById = new Map(ds.forms.map(f => [f.form_id, f]));
const pilotForm = new Map(ds.effectiveTokenForms.map(t => [t.token_id, t.form_id]));
const ctxForm = new Map(ds.forms.filter(f => f.context_token).map(f => [f.context_token, f.form_id]));
const defaultForm = new Map(ds.forms.filter(f => f.basis === "rule_default").map(f => [f.surface, f]));
const formOf = t => formById.get(pilotForm.get(t.token_id)) || formById.get(ctxForm.get(t.token_id)) || defaultForm.get(t.text) || null;
const stemOf = t => { const f = formOf(t); const s = f && (f.segments || []).find(x => x.type === "stem"); return { lemma: s ? s.lemma_id : null, pos: s ? s.pos : null, aspect: f && f.morphology ? f.morphology.aspect || null : null }; };

const byAyah = new Map();
ds.tokens.forEach(t => { if (!byAyah.has(t.ayah_id)) byAyah.set(t.ayah_id, []); byAyah.get(t.ayah_id).push(t); });
byAyah.forEach(a => a.sort((x, y) => x.position - y.position));

// roles are keyed by the queue item id (the spelling strings differ only in mark order, so never compare them as literals)
const ROLE = { "cf093c09": "ma", "5a13b150": "ma", "f688b4d3": "ma", "97885320": "ma", "61045146": "ma", "8695f022": "ma", "c722291c": "lamma", "9f66be3a": "lahum", "08672d15": "ya", "a3c88176": "alla", "f5cdf37a": "ala" };
const roleOf = id => ROLE[id.replace("lrq-homograph-", "")];
const INNA = new Set(["inna-1", "anna-1"]);
const sample = (arr, n) => arr.slice(0, n);

function cueFor(role, toks, i) {
  const next = toks[i + 1] ? stemOf(toks[i + 1]) : { lemma: null, pos: null, aspect: null };
  const window = toks.slice(i + 1, i + 7).map(stemOf);
  if (role === "ma") {
    if (next.lemma === "daraa-1") return "followed_by_dara_verb";
    if (window.some(w => w.lemma === "illa-1")) return "illa_within_6_tokens";
    if (next.lemma === "kaana-1") return "followed_by_kaana";
    if (next.pos === "verb") return "followed_by_verb";
    return "other";
  }
  if (role === "lamma") return next.pos === "verb" && next.aspect === "maadi" ? "followed_by_past_verb" : next.pos === "verb" ? "followed_by_other_verb" : "followed_by_non_verb";
  if (role === "lahum") {
    const prev = toks[i - 1] ? stemOf(toks[i - 1]) : { lemma: null };
    return INNA.has(prev.lemma) ? "after_inna_or_anna" : "other";
  }
  if (role === "alla") {
    if (next.pos !== "verb") return next.lemma === null ? "next_word_unresolved" : "followed_by_non_verb";
    return /ُ$/.test((toks[i + 1].text || "").replace(/[ۖ-ۭ]/g, "")) ? "verb_surface_ends_in_damma" : "verb_other_ending";   // surface vocalisation only; QURRA does not model mood
  }
  if (role === "ala") return INNA.has(next.lemma) ? "followed_by_inna_or_anna" : next.pos === "verb" ? (next.aspect === "mudari" ? "followed_by_imperfect_verb" : "followed_by_past_verb") : "other";
  return "none";
}

const out = { schema: "qurra-homograph-cues/1",
  note: "Read-only aid for lexical review batch 1. A cue is a structural hint about where a reviewer should look first. It assigns no reading, overrides no default, and changes no analysis. Tokens that already carry a token-level context reading, or a pilot analysis, are not listed.",
  spellings: [] };
if (batch.length !== 11 || !batch.every(i => roleOf(i.id))) throw new Error("the first batch no longer holds the eleven expected homograph items; update ROLE");
for (const it of batch) {
  const rec = { rank: it.rank, id: it.id, spelling: it.form, default_reading: it.facts.readings[0], alternatives: it.facts.readings.slice(1), tokens: 0, cue_counts: {}, cue_examples: {}, token_list: [] };
  ds.tokens.forEach(t => {
    if (t.text !== it.form || pilotForm.has(t.token_id) || ctxForm.has(t.token_id)) return;
    const toks = byAyah.get(t.ayah_id), i = toks.findIndex(x => x.token_id === t.token_id);
    const cue = cueFor(roleOf(it.id), toks, i);
    const nx = toks[i + 1], pv = toks[i - 1];
    rec.tokens++;
    rec.cue_counts[cue] = (rec.cue_counts[cue] || 0) + 1;
    (rec.cue_examples[cue] = rec.cue_examples[cue] || []).length < 5 && rec.cue_examples[cue].push(t.token_id);
    rec.token_list.push({ token: t.token_id, cue, previous: pv ? pv.text : null, next: nx ? nx.text : null, next_lemma: nx ? stemOf(nx).lemma : null });
  });
  out.spellings.push(rec);
}
const text = JSON.stringify(out, null, 1) + "\n";
if (require.main === module) {
  if (process.argv.includes("--check")) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") !== text) { console.error("STALE " + path.relative(ROOT, OUT) + " — run: node scripts/report/homograph-cues.js"); process.exitCode = 1; }
    else console.log("homograph cues: up to date");
  } else {
    fs.writeFileSync(OUT, text); console.log("wrote " + path.relative(ROOT, OUT));
    out.spellings.forEach(s => console.log(s.rank, s.spelling, s.tokens, JSON.stringify(s.cue_counts)));
  }
}
module.exports = { out };
