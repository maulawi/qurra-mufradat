"use strict";
/* Re-verification of the homograph cues against the CURRENT token records (read-only helpers).

   A cue is a navigation aid: where a reviewer should look first. It is never a grammatical analysis and never a reading.
   This module recomputes each cue from the current tokens and analyses, independently of the code that wrote the cue file,
   and reports mismatches, plus the cases the cue misses.

   Roles are keyed by the queue item id (the spelling strings differ only in mark order, so literals are never compared). */
const { skeleton } = require("./arabic");

const ROLE = { "cf093c09": "ma", "5a13b150": "ma", "f688b4d3": "ma", "97885320": "ma", "61045146": "ma", "8695f022": "ma",
  "c722291c": "lamma", "8ecc9cae": "lamma", "9f66be3a": "lahum", "08672d15": "ya", "a3c88176": "alla", "f5cdf37a": "ala" };
const roleOf = id => ROLE[String(id).replace("lrq-homograph-", "")];

function world(ds) {
  const byId = new Map(ds.tokens.map(t => [t.token_id, t]));
  const ayah = new Map();
  ds.tokens.forEach(t => { if (!ayah.has(t.ayah_id)) ayah.set(t.ayah_id, []); ayah.get(t.ayah_id).push(t); });
  ayah.forEach(a => a.sort((x, y) => x.position - y.position));
  const fById = new Map(ds.forms.map(f => [f.form_id, f]));
  const pilot = new Map(ds.effectiveTokenForms.map(t => [t.token_id, t.form_id]));
  const ctx = new Map(ds.forms.filter(f => f.context_token).map(f => [f.context_token, f.form_id]));
  const dflt = new Map(ds.forms.filter(f => f.basis === "rule_default").map(f => [f.surface, f]));
  const formOf = t => fById.get(pilot.get(t.token_id)) || fById.get(ctx.get(t.token_id)) || dflt.get(t.text) || null;
  const stem = t => { const f = t && formOf(t); const s = f && f.segments.find(x => x.type === "stem"); return { lemma: s ? s.lemma_id : null, pos: s ? s.pos : null, aspect: f && f.morphology ? f.morphology.aspect || null : null, unresolved: !f || f.resolution === "unresolved" }; };
  return { ds, byId, ayah, pilot, ctx, formOf, stem };
}

function cueAgain(w, role, nbrs, i) {
  const nx = nbrs[i + 1], nxs = nx ? w.stem(nx) : { lemma: null, pos: null, aspect: null };
  const win = nbrs.slice(i + 1, i + 7).map(x => w.stem(x).lemma);
  if (role === "ma") return nxs.lemma === "daraa-1" ? "followed_by_dara_verb" : win.includes("illa-1") ? "illa_within_6_tokens" : nxs.lemma === "kaana-1" ? "followed_by_kaana" : nxs.pos === "verb" ? "followed_by_verb" : "other";
  if (role === "lamma") return nxs.pos === "verb" ? (nxs.aspect === "maadi" ? "followed_by_past_verb" : "followed_by_other_verb") : "followed_by_non_verb";
  if (role === "lahum") { const pv = nbrs[i - 1] ? w.stem(nbrs[i - 1]).lemma : null; return pv === "inna-1" || pv === "anna-1" ? "after_inna_or_anna" : "other"; }
  if (role === "alla") { if (nxs.pos !== "verb") return nxs.lemma === null ? "next_word_unresolved" : "followed_by_non_verb"; return /ُ$/.test(nx.text.replace(/[ۖ-ۭ]/g, "")) ? "verb_surface_ends_in_damma" : "verb_other_ending"; }
  if (role === "ala") return nxs.lemma === "inna-1" || nxs.lemma === "anna-1" ? "followed_by_inna_or_anna" : nxs.pos === "verb" ? (nxs.aspect === "mudari" ? "followed_by_imperfect_verb" : "followed_by_past_verb") : "other";
  return "none";
}

/** Recompute the cue file against the current records. cues: the homograph-cues JSON; items: queue items (any rank). */
function verifyCueFile(w, cues, items) {
  const out = { spellings: [], total_tokens: 0, mismatches: 0, dara_missed_tokens: [], dara_cue_tokens: [], spellings_not_in_queue: [] };
  for (const sp of cues.spellings) {
    const q = items.find(i => i.id === sp.id);
    if (!q) { out.spellings_not_in_queue.push(sp.id); continue; }
    const role = roleOf(sp.id);
    const rec = { id: sp.id, spelling: q.form, tokens: sp.tokens, queue_tokens: q.tokens, bad_token: 0, bad_neighbour: 0, bad_next_lemma: 0, bad_cue: 0, next_unresolved: 0 };
    sp.token_list.forEach(t => {
      const tok = w.byId.get(t.token);
      if (!tok || tok.text !== q.form) { rec.bad_token++; return; }
      const nbrs = w.ayah.get(tok.ayah_id), i = nbrs.findIndex(x => x.token_id === t.token);
      if ((nbrs[i - 1] ? nbrs[i - 1].text : null) !== t.previous || (nbrs[i + 1] ? nbrs[i + 1].text : null) !== t.next) rec.bad_neighbour++;
      if ((nbrs[i + 1] ? w.stem(nbrs[i + 1]).lemma : null) !== t.next_lemma) rec.bad_next_lemma++;
      if (cueAgain(w, role, nbrs, i) !== t.cue) rec.bad_cue++;
      if (nbrs[i + 1] && w.stem(nbrs[i + 1]).unresolved) rec.next_unresolved++;
      if (role === "ma" && nbrs[i + 1] && /^[انتي]?در[يى]/.test(skeleton(nbrs[i + 1].text))) {
        (t.cue === "followed_by_dara_verb" ? out.dara_cue_tokens : out.dara_missed_tokens).push({ token: t.token, next: nbrs[i + 1].text, next_lemma: w.stem(nbrs[i + 1]).lemma, cue: t.cue });
      }
    });
    out.total_tokens += sp.tokens; out.mismatches += rec.bad_token + rec.bad_neighbour + rec.bad_next_lemma + rec.bad_cue;
    out.spellings.push(rec);
  }
  return out;
}

/** Cues for a spelling the cue file does not cover (computed, never stored as a reading). */
function computeCues(w, itemId, form) {
  const role = roleOf(itemId);
  const res = { role, tokens: 0, cue_counts: {}, cue_examples: {}, token_list: [] };
  w.ds.tokens.forEach(t => {
    if (t.text !== form || w.pilot.has(t.token_id) || w.ctx.has(t.token_id)) return;
    const nbrs = w.ayah.get(t.ayah_id), i = nbrs.findIndex(x => x.token_id === t.token_id);
    const cue = cueAgain(w, role, nbrs, i), nx = nbrs[i + 1];
    res.tokens++; res.cue_counts[cue] = (res.cue_counts[cue] || 0) + 1;
    (res.cue_examples[cue] = res.cue_examples[cue] || []).length < 6 && res.cue_examples[cue].push(t.token_id);
    res.token_list.push({ token: t.token_id, cue, next: nx ? nx.text : null });
  });
  return res;
}

module.exports = { ROLE, roleOf, world, cueAgain, verifyCueFile, computeCues };
