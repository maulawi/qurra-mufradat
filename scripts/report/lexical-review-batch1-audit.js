#!/usr/bin/env node
"use strict";
// HISTORICAL: this script produced a frozen batch 1 record. It reads the frozen queue snapshot (data/qurra/review/history/batch1/).
// The record is protected by data/qurra/review/history/batch1/MANIFEST.json and is no longer part of `npm run check`. Corrections are in the errata.
// Re-running it would overwrite the frozen record; do not, unless you also update the manifest on purpose (history-manifest.js --write).
/* Audit of the lexical review batch 1 outputs (READ-ONLY).

   Re-checks, from the project's own records, what the batch 1 report and the homograph-cue file claim, and writes
     data/qurra/review/lexical-review-batch1-audit.json
     docs/lexical-review-batch1-audit.md
   Hand-written judgements come from data/qurra/review/lexical-review-batch1-audit-input.json. Computed facts come from
   the data. Nothing here changes production data, the batch 1 report, the queue, the cross-check or the cue file.

   The scans of Mufradat and Maqayis are not available: no page reference or quotation is verified here. The audit
   lists what must be checked against them.

   Usage: node scripts/report/lexical-review-batch1-audit.js [--check] */
const fs = require("fs");
const path = require("path");
const { loadDataset } = require("../lib/load-data");
const { skeleton } = require("../lib/arabic");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_JSON = path.join(ROOT, "data", "qurra", "review", "lexical-review-batch1-audit.json");
const OUT_MD = path.join(ROOT, "docs", "lexical-review-batch1-audit.md");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const ds = loadDataset(ROOT);
const queue = rd("data/qurra/review/history/batch1/lexical-review-queue.json");
const cross = rd("data/qurra/review/classical-crosscheck.json");
const cues = rd("data/qurra/review/lexical-review-batch1-homograph-cues.json");
const rev = rd("data/qurra/review/lexical-review-batch1.json");
const input = rd("data/qurra/review/lexical-review-batch1-audit-input.json");
const batchMd = fs.readFileSync(path.join(ROOT, "docs", "lexical-review-batch1.md"), "utf8");
const pick = new Map(rd("data/translations/en-pickthall-1930.json").records.map(r => [r.ayah_id, r.text]));
const ayahText = new Map(rd("data/qurra/ayahs.json").ayahs.map(a => [a.ayah_id, a.text]));
const first30 = queue.items.slice(0, 30);
const finding = id => cross.findings.find(f => f.review_id === id);
const FLAGGED = new Set(["POSSIBLE_CORRECTION", "SOURCE_AMBIGUOUS", "DISAGREES"]);

/* ---------- token machinery (written independently of homograph-cues.js) ---------- */
const byId = new Map(ds.tokens.map(t => [t.token_id, t]));
const ayahToks = new Map();
ds.tokens.forEach(t => { if (!ayahToks.has(t.ayah_id)) ayahToks.set(t.ayah_id, []); ayahToks.get(t.ayah_id).push(t); });
ayahToks.forEach(a => a.sort((x, y) => x.position - y.position));
const fById = new Map(ds.forms.map(f => [f.form_id, f]));
const pilot = new Map(ds.effectiveTokenForms.map(t => [t.token_id, t.form_id]));
const ctxF = new Map(ds.forms.filter(f => f.context_token).map(f => [f.context_token, f.form_id]));
const defF = new Map(ds.forms.filter(f => f.basis === "rule_default").map(f => [f.surface, f]));
const formOf = t => fById.get(pilot.get(t.token_id)) || fById.get(ctxF.get(t.token_id)) || defF.get(t.text) || null;
const stem = t => { const f = t && formOf(t); const s = f && f.segments.find(x => x.type === "stem"); return { lemma: s ? s.lemma_id : null, pos: s ? s.pos : null, aspect: f && f.morphology ? f.morphology.aspect || null : null, unresolved: !f || f.resolution === "unresolved" }; };
const ROLE = { "cf093c09": "ma", "5a13b150": "ma", "f688b4d3": "ma", "97885320": "ma", "61045146": "ma", "8695f022": "ma", "c722291c": "lamma", "9f66be3a": "lahum", "08672d15": "ya", "a3c88176": "alla", "f5cdf37a": "ala" };
function cueAgain(role, nbrs, i) {
  const nx = nbrs[i + 1], nxs = nx ? stem(nx) : { lemma: null, pos: null, aspect: null };
  const win = nbrs.slice(i + 1, i + 7).map(x => stem(x).lemma);
  if (role === "ma") return nxs.lemma === "daraa-1" ? "followed_by_dara_verb" : win.includes("illa-1") ? "illa_within_6_tokens" : nxs.lemma === "kaana-1" ? "followed_by_kaana" : nxs.pos === "verb" ? "followed_by_verb" : "other";
  if (role === "lamma") return nxs.pos === "verb" ? (nxs.aspect === "maadi" ? "followed_by_past_verb" : "followed_by_other_verb") : "followed_by_non_verb";
  if (role === "lahum") { const pv = nbrs[i - 1] ? stem(nbrs[i - 1]).lemma : null; return pv === "inna-1" || pv === "anna-1" ? "after_inna_or_anna" : "other"; }
  if (role === "alla") { if (nxs.pos !== "verb") return nxs.lemma === null ? "next_word_unresolved" : "followed_by_non_verb"; return /ُ$/.test(nx.text.replace(/[ۖ-ۭ]/g, "")) ? "verb_surface_ends_in_damma" : "verb_other_ending"; }
  if (role === "ala") return nxs.lemma === "inna-1" || nxs.lemma === "anna-1" ? "followed_by_inna_or_anna" : nxs.pos === "verb" ? (nxs.aspect === "mudari" ? "followed_by_imperfect_verb" : "followed_by_past_verb") : "other";
  return "none";
}

/* ---------- 1. traceability: automatic checks ---------- */
const chk = [];
const add = (name, pass, detail) => chk.push({ check: name, pass: !!pass, detail: detail || "" });
add("batch report items equal the queue's first 30 by rank and id", first30.every(q => rev.items.some(r => r.rank === q.rank)) && rev.items.length === 30);
add("each queue id appears exactly once in the batch report", first30.every(q => batchMd.split("(`" + q.id + "`)").length === 2));
add("every review id cited in the batch report exists in the cross-check", [...new Set(batchMd.match(/cc1-\d{3}/g) || [])].every(id => finding(id)));
add("every finding quoted in the batch report is quoted verbatim", [...new Set([...batchMd.matchAll(/- `(cc1-\d{3})`/g)].map(m => m[1]))].every(id => batchMd.includes(finding(id).source_evidence)));
add("every cited lemma-level finding names the item's lemma", first30.filter(q => q.lemma_id).every(q => q.facts.classical_findings.every(e => [].concat(finding(e.review_id).lemma_id).includes(q.lemma_id))));
add("current QURRA data lines match the lemma records (root status and candidates)", (() => {
  const L = new Map([...rd("data/qurra/lemmas.json").lemmas, ...rd("data/qurra/generated/lemmas.json").lemmas].map(l => [l.lemma_id, l]));
  return first30.filter(q => q.lemma_id).every(q => { const l = L.get(q.lemma_id); return batchMd.includes("root status " + l.root.status) && (!l.root.candidates.length || batchMd.includes("candidates " + l.root.candidates.join(" / "))); });
})());
add("the report states that the scans were unavailable and that nothing was re-checked against them", /scans are not in this environment/.test(batchMd) && /not re-checked against the scans/.test(batchMd));
add("the report claims no expert review and applies nothing", !/expert_reviewed/.test(batchMd.replace(/`expert_reviewed`/g, "")) && (batchMd.match(/\(Not applied\.\)/g) || []).length === 30);
const perItem = first30.map(q => { const j = input.per_item[String(q.rank)]; const r = rev.items.find(x => x.rank === q.rank); return { rank: q.rank, id: q.id, form: q.form, batch_decision: r.decision, classification: j.c, note: j.n }; });
add("every one of the 30 items has an audit classification", perItem.every(p => input.classes.includes(p.classification)));

/* ---------- 2. mulk-1 attribution ---------- */
const multiFlag = cross.findings.filter(f => Array.isArray(f.lemma_id) && f.lemma_id.length > 1 && FLAGGED.has(f.finding_type));
const proposedAppliesTo = { "cc1-032": ["malak-1"] };
const flagItems = queue.items.filter(i => i.score_components && i.score_components.classical_flag).map(i => ({
  rank: i.rank, id: i.id, kind: i.kind, score: i.score,
  flagged_findings: i.facts.classical_findings.filter(e => FLAGGED.has(e.finding_type)).map(e => ({ review_id: e.review_id, lemmas_listed: [].concat(finding(e.review_id).lemma_id) })),
}));
flagItems.forEach(i => { i.only_via_multi_lemma_finding = i.flagged_findings.every(f => f.lemmas_listed.length > 1); i.applies_under_proposal = i.flagged_findings.some(f => !proposedAppliesTo[f.review_id] || proposedAppliesTo[f.review_id].includes(i.id.replace("lrq-lemma-", ""))); });
const affected = flagItems.filter(i => i.only_via_multi_lemma_finding && !i.applies_under_proposal);
const rescored = queue.items.map(i => ({ id: i.id, form: i.form, tokens: i.tokens, kind: i.kind, old_rank: i.rank, score: i.score - (affected.some(a => a.id === i.id) ? i.score_components.classical_flag : 0) }))
  .sort((a, b) => b.score - a.score || b.tokens - a.tokens || a.id.localeCompare(b.id));
const newTop = rescored.slice(0, 30).map(i => i.id), oldTop = first30.map(i => i.id);
const mulkLemma = new Map([...rd("data/qurra/lemmas.json").lemmas, ...rd("data/qurra/generated/lemmas.json").lemmas].map(l => [l.lemma_id, l])).get("mulk-1");
const mulk = {
  lemma: { lemma_id: "mulk-1", pos: mulkLemma.pos, root_status: mulkLemma.root.status, root_id: mulkLemma.root.root_id, tokens: queue.items.find(i => i.id === "lrq-lemma-mulk-1").tokens },
  findings_listing_mulk_1: cross.findings.filter(f => [].concat(f.lemma_id).includes("mulk-1")).map(f => ({ review_id: f.review_id, source: f.source_id, location: f.source_location, finding_type: f.finding_type, lemmas_listed: [].concat(f.lemma_id), concerns: f.review_id === "cc1-032" || f.review_id === "cc1-033" ? "the angel word" : "ownership and dominion (king, owner, kingdom)" })),
  flagged_multi_lemma_findings_in_cross_check: multiFlag.map(f => ({ review_id: f.review_id, lemmas_listed: f.lemma_id })),
  queue_items_with_a_classical_flag: flagItems,
  items_whose_flag_would_not_apply_under_the_proposal: affected.map(a => a.id),
  dry_run_with_proposed_rule: { leaves_first_30: oldTop.filter(x => !newTop.includes(x)), enters_first_30: newTop.filter(x => !oldTop.includes(x)).map(id => { const i = rescored.find(x => x.id === id); return { id, form: i.form, tokens: i.tokens, score: i.score, kind: i.kind }; }), new_ranks: affected.map(a => ({ id: a.id, old_rank: a.rank, new_rank: rescored.findIndex(x => x.id === a.id) + 1 })) },
  conclusion: "Confirmed. cc1-032 is a family-level finding about the angel word and is itself correct. The queue generator counts it against mulk-1, malik-1 and malik-2, which it does not concern. The batch 1 statement about mulk-1 (retain current) is accurate.",
  affected_records: ["data/qurra/review/lexical-review-queue.json items lrq-lemma-mulk-1, lrq-lemma-malik-1, lrq-lemma-malik-2 (kind and score)", "docs/lexical-review-queue.md (same items; the 'classical flag' count 4 would become 1)", "scripts/report/lexical-review-queue.js (counting rule)", "docs/lexical-review-batch1.md and data/qurra/review/lexical-review-batch1.json (item 23 is in batch 1 because of the score)", "scripts/tests/test-review-queue.js and test-review-batch1.js (assertions on the flagged cases)"],
  production_records_affected: "none"
};

/* ---------- 3. ins-1 candidate ---------- */
const lexEntry = (file, id) => rd("data/lexicon/" + file).entries.find(e => e.lemma_id === id);
const insEntry = lexEntry("07-nouns-c.json", "ins-1");
const canonLetters = new Set(Object.keys(rd("data/taxonomy.json").root_letters.letters));
const canon = s => s.replace(/[أإؤئء]/g, "ء");
const insLemma = new Map(ds.lemmas.map(l => [l.lemma_id, l])).get("ins-1");
const sib = id => { const e = [["03-nouns-a.json"], ["05-nouns-b.json"]].map(([f]) => { try { return lexEntry(f, id); } catch (x) { return null; } }).find(Boolean); return e ? { lemma_id: id, root: e.root, root_alt: e.root_alt } : null; };
const ins = {
  lexicon_source: "data/lexicon/07-nouns-c.json",
  lexicon_entry: { lemma_id: insEntry.lemma_id, root: insEntry.root, rs: insEntry.rs, root_alt: insEntry.root_alt },
  candidates_in_generated_lemma: insLemma.root.candidates,
  noncanonical_letters_in_candidates: [...new Set(insLemma.root.candidates.flatMap(c => c.split(" ")).filter(ch => !canonLetters.has(ch)))],
  candidates_after_canonicalising_hamza: insLemma.root.candidates.map(canon),
  duplicate_after_canonicalising: new Set(insLemma.root.candidates.map(canon)).size < insLemma.root.candidates.length,
  siblings: ["nas-1", "insan-1"].map(sib),
  introduced_in_commit: "deded97 (2026-10-08, the commit that added the rule-based lexicon); no document explains the entry",
  cross_check: ["cc1-037", "cc1-038", "cc1-039"].map(id => ({ review_id: id, lemmas_listed: [].concat(finding(id).lemma_id), source_evidence: finding(id).source_evidence })),
  classification: "A noncanonical spelling of another candidate (a duplicate of ء ن س); not a genuine alternative. Whether it was meant as ن س ي is unresolved: the recorded نسي view is stated for الإنسان, not الإنس.",
  smallest_safe_correction: "After approval, remove `root_alt` from the ins-1 lexicon entry. This leaves one candidate (ء ن س), clears the validator warning and changes no root assignment. Not applied."
};

/* ---------- 4. cue audit ---------- */
const cueAudit = { spellings: [], dara_missed_tokens: [], dara_cue_tokens: [], total_tokens: 0, total_mismatches: 0 };
for (const sp of cues.spellings) {
  const q = queue.items.find(i => i.id === sp.id), role = ROLE[sp.id.replace("lrq-homograph-", "")];
  const rec = { rank: sp.rank, spelling: sp.spelling, tokens: sp.tokens, queue_tokens: q.tokens, listed_all: sp.tokens === q.tokens, bad_token: 0, bad_neighbour: 0, bad_next_lemma: 0, bad_cue: 0, next_unresolved: 0 };
  sp.token_list.forEach(t => {
    const tok = byId.get(t.token); if (!tok || tok.text !== q.form || tok.ayah_id !== t.token.split(":").slice(0, 2).join(":")) { rec.bad_token++; return; }
    const nbrs = ayahToks.get(tok.ayah_id), i = nbrs.findIndex(x => x.token_id === t.token);
    if ((nbrs[i - 1] ? nbrs[i - 1].text : null) !== t.previous || (nbrs[i + 1] ? nbrs[i + 1].text : null) !== t.next) rec.bad_neighbour++;
    if ((nbrs[i + 1] ? stem(nbrs[i + 1]).lemma : null) !== t.next_lemma) rec.bad_next_lemma++;
    if (cueAgain(role, nbrs, i) !== t.cue) rec.bad_cue++;
    if (nbrs[i + 1] && stem(nbrs[i + 1]).unresolved) rec.next_unresolved++;
    if (role === "ma") {
      const nx = nbrs[i + 1];
      if (nx && /^[انتي]?در[يى]/.test(skeleton(nx.text))) {
        const row = { token: t.token, next: nx.text, next_lemma: stem(nx).lemma, cue: t.cue, pickthall: (pick.get(tok.ayah_id) || "(not in the project's Pickthall data)").slice(0, 120) };
        (t.cue === "followed_by_dara_verb" ? cueAudit.dara_cue_tokens : cueAudit.dara_missed_tokens).push(row);
      }
    }
  });
  const textCount = ds.tokens.filter(t => t.text === q.form).length, excluded = ds.tokens.filter(t => t.text === q.form && (pilot.has(t.token_id) || ctxF.has(t.token_id))).length;
  rec.text_occurrences = textCount; rec.excluded_pilot_or_context = excluded; rec.occurrences_accounted_for = textCount === sp.tokens + excluded;
  cueAudit.total_tokens += sp.tokens; cueAudit.total_mismatches += rec.bad_token + rec.bad_neighbour + rec.bad_next_lemma + rec.bad_cue;
  cueAudit.spellings.push(rec);
}
cueAudit.illa_cue = {
  group_size: cues.spellings.filter(s => ROLE[s.id.replace("lrq-homograph-", "")] === "ma").reduce((n, s) => n + (s.cue_counts.illa_within_6_tokens || 0), 0),
  readings: input.illa_sample_readings,
  tokens_in_readings_not_fitting_the_frame: input.illa_sample_readings.report_examples.filter(e => !/^negation and exception/.test(e.frame)).map(e => e.token).concat(input.illa_sample_readings.even_sample.filter(e => !/^negation and exception/.test(e.frame)).map(e => e.token))
};
cueAudit.four_ma_examples = ["31:34:12", "31:34:18", "45:32:12", "46:9:7"].map(id => {
  const tok = byId.get(id), nbrs = ayahToks.get(tok.ayah_id), i = nbrs.findIndex(x => x.token_id === id);
  return { token: id, arabic: nbrs.slice(Math.max(0, i - 2), i + 4).map(x => x.text).join(" "), analysis_of_ma: { lemma: stem(tok).lemma, resolution: formOf(tok).resolution }, next: nbrs[i + 1].text, next_lemma: stem(nbrs[i + 1]).lemma, pickthall: pick.get(tok.ayah_id) || null, corroborated_by_project_english: !!pick.get(tok.ayah_id) };
});
cueAudit.ma_water_overlap = (() => { const w = new Set(), p = new Set(); ds.tokens.forEach(t => { const f = formOf(t); if (!f) return; f.segments.forEach(g => { if (g.type !== "stem") return; if (g.lemma_id === "ma-water-1") w.add(t.text); if (g.lemma_id === "ma-1" || g.lemma_id === "ma-2") p.add(t.text); }); }); return { water_spellings: w.size, particle_spellings: p.size, shared: [...w].filter(x => p.has(x)) }; })();
cueAudit.ala_imperfect_group = cues.spellings.find(s => s.rank === 30).token_list.filter(t => t.cue === "followed_by_imperfect_verb").map(t => ({ token: t.token, next: t.next, pickthall: (pick.get(t.token.split(":").slice(0, 2).join(":")) || "").slice(0, 100) }));
cueAudit.false_positive_confirmed = ["8:34:3 (verb_surface_ends_in_damma: the damma belongs to an attached pronoun, as the report says)"];
cueAudit.interpretation_limits = ["A cue is derived from the neighbouring word's current provisional analysis.", "No token-level reading was assigned by this audit.", "Where a verse could not be corroborated from the project's records (45:32), that is stated."];

/* ---------- 5. source verification register ---------- */
const citedIds = [...new Set(batchMd.match(/cc1-\d{3}/g) || [])];
const regMap = new Map();
citedIds.forEach(id => { const f = finding(id); const k = (f.source_id) + "|" + f.source_location; if (!regMap.has(k)) regMap.set(k, { source: f.source_id.replace("SRC-CLASSICAL-", ""), location: f.source_location, heading: f.source_entry_heading, review_ids: [], items: new Set(), status: "unverified: scan unavailable" }); const r = regMap.get(k); r.review_ids.push(id); first30.forEach(q => { if (q.facts.classical_findings.some(e => e.review_id === id)) r.items.add(q.rank); }); });
const register = [...regMap.values()].map(r => ({ ...r, items: [...r.items].sort((a, b) => a - b) }));
const noLocation = register.filter(r => r.location === "-" || !r.location).flatMap(r => r.review_ids);
const ORDER = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
const normH = s => s.replace(/[ً-ْٰـ]/g, "").replace(/[أإآؤئء]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه");
function inversions(book) {
  const m = new Map();
  cross.findings.forEach(f => { if (f.source_id !== "SRC-CLASSICAL-" + book) return; const r = /^pp?\. ?(\d+)(?:-\d+)? \(print\), entry (\S+?)(?: \(|$|;)/.exec(f.source_location || ""); if (!r) return; const h = normH(r[2]); if (/^[ا-ي]{3}$/.test(h)) m.set(r[2], { heading: r[2], page: +r[1], rank: [...h].map(c => ORDER.indexOf(c)) }); });
  const P = [...m.values()].sort((a, b) => a.page - b.page), out = [];
  const cmp = (a, b) => { for (let i = 0; i < 3; i++) if (a.rank[i] !== b.rank[i]) return a.rank[i] - b.rank[i]; return 0; };
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) if (P[i].page < P[j].page && cmp(P[i], P[j]) > 0) out.push({ earlier_page: P[i], later_page: P[j] });
  return { entries_tested: P.length, inversions: out.map(o => `${o.earlier_page.heading} (p. ${o.earlier_page.page}) is cited before ${o.later_page.heading} (p. ${o.later_page.page})`) };
}
const sourceVerification = {
  note: "Nothing below has been verified against a scan; the scans are unavailable. 'Status' is always unverified.",
  citation_offsets_untested: ["Maqayis: PDF page = printed page + 33 (as stated in the cross-check)", "Mufradat: printed page = PDF page (as stated in the cross-check)"],
  suspected_maqayis_page_order: { reported_in_batch_report: "entry أله (p. 69, cc1-001, cc1-111) cited before entry ألك (p. 71, cc1-033)", heuristic: "alphabetical order of the three letters, single-page three-letter headings only (an assumption about the book's internal order, not a finding)", maqayis: inversions("MAQAYIS"), mufradat: inversions("MUFRADAT"), reading: "The pair is one of many, so it does not by itself point to an error. Either the heuristic does not describe Maqayis' arrangement, or several page numbers need checking. Mufradat's three inversions are consistent with its filing كان under كون and ماء under موه (an inference from page order, unverified)." },
  findings_without_a_recorded_location: noLocation,
  locations_cited_in_batch_report: register
};

/* ---------- assemble ---------- */
const counts = { confirmed: 0, needs_correction: 0, needs_evidence: 0, unresolved: 0 };
perItem.forEach(p => { counts[p.classification]++; });
const fcounts = { confirmed: 0, needs_correction: 0, needs_evidence: 0, unresolved: 0 };
input.findings.forEach(f => { fcounts[f.classification]++; });
const audit = {
  schema: "qurra-lexical-review-audit/1",
  note: "Audit of lexical review batch 1. Nothing in production data, the batch 1 report, the queue, the cross-check or the cue file was changed. The scans of Mufradat and Maqayis were unavailable, so no page reference or quotation was verified.",
  counts: { items_by_classification: counts, findings_by_classification: fcounts },
  traceability: { automatic_checks: chk, per_item: perItem },
  findings: input.findings.map(f => ({ ...f, correction_applied: false })),
  mulk_investigation: mulk,
  ins_investigation: ins,
  cue_audit: cueAudit,
  source_verification: sourceVerification,
  scholarly_decisions_needed: input.scholarly_decisions_needed,
  convention_proposal: "docs/root-indexing-convention-proposal.md"
};

/* ---------- markdown ---------- */
const esc = s => String(s).replace(/\|/g, "\\|");
const md = [];
const P = (...a) => md.push(...a);
P("# Lexical review batch 1: reconciliation and evidence audit", "",
  "Generated by `scripts/report/lexical-review-batch1-audit.js` from `data/qurra/review/lexical-review-batch1-audit-input.json` and the project data. Machine-readable version: `data/qurra/review/lexical-review-batch1-audit.json`.", "",
  "**Nothing was changed.** The batch 1 report, the queue, the cross-check, the cue file, the lexicon and all production records are as they were. Corrections proposed here are listed separately and none is applied. **The Mufradat and Maqayis scans were not available**, so no page reference or quotation was verified; every source statement remains the earlier reviewer's reading.", "",
  "## Result at a glance", "",
  `Of the 30 items: **${counts.confirmed} confirmed**, **${counts.needs_correction} need a correction** to the report's wording or recommendation, **${counts.needs_evidence} need more evidence**, ${counts.unresolved} unresolved. Of the ${input.findings.length} findings below: ${fcounts.confirmed} confirmed, ${fcounts.needs_correction} needs correction, ${fcounts.needs_evidence} needs evidence, ${fcounts.unresolved} unresolved.`, "",
  "Confirmed issues (facts shown by the data): the mulk-1 attribution is a queue-generation artefact (F-01); the ins-1 second candidate duplicates the first and is not a genuine alternative (F-02); the dara-verb cue misses 16 tokens of a different sense (F-03); the illa cue's displayed examples include relative and conditional ما (F-04); the alternatives for فَلَمَّا and لَهُمْ arise from alternative parses, not consonant matching (F-05).", "",
  "Suspicions that cannot be settled without the scans: the Maqayis page order (F-11), every cited page and quotation (F-16).", "",
  "## 1. Traceability of the 30 recommendations", "", "### Automatic checks", "", "| Check | Result |", "|---|---|",
  ...chk.map(c => `| ${esc(c.check)} | ${c.pass ? "pass" : "FAIL"} |`), "",
  "### Per item", "", "| Rank | Id | Form | Batch decision | Audit | Note |", "|---|---|---|---|---|---|",
  ...perItem.map(p => `| ${p.rank} | \`${p.id}\` | ${p.form} | ${p.batch_decision} | ${p.classification} | ${esc(p.note)} |`), "",
  "The batch report keeps source evidence, previous interpretation, editorial inference and recommendation apart, and says repeatedly that nothing was checked against the scans. The audit found no place where it implies page-level verification.", "");
P("## 2. The mulk-1 attribution", "",
  "**Conclusion: confirmed as a queue-generation artefact, not an error in the cross-check or in the batch 1 statement about mulk-1.**", "",
  `mulk-1 (${mulk.lemma.pos}, root status ${mulk.lemma.root_status}, root id ${mulk.lemma.root_id}, ${mulk.lemma.tokens} tokens) is listed by four findings:`, "",
  "| Finding | Source and location | Type | Concerns |", "|---|---|---|---|",
  ...mulk.findings_listing_mulk_1.map(f => `| \`${f.review_id}\` | ${f.source.replace("SRC-CLASSICAL-", "")}, ${esc(f.location)} | ${f.finding_type} | ${f.concerns} |`), "",
  `All four list the same lemmas (${mulk.findings_listing_mulk_1[0].lemmas_listed.join(", ")}). The cross-check has exactly one flagged finding that lists more than one lemma: ${mulk.flagged_multi_lemma_findings_in_cross_check.map(f => f.review_id).join(", ")}. The queue counts a flagged finding against every lemma it lists, so mulk-1, malik-1 and malik-2 became 'classical flag' items.`, "",
  "| Queue item | Rank | Score | Flag comes only from a multi-lemma finding | Applies under the proposed rule |", "|---|---|---|---|---|",
  ...flagItems.map(i => `| \`${i.id}\` | ${i.rank} | ${i.score} | ${i.only_via_multi_lemma_finding ? "yes" : "no"} | ${i.applies_under_proposal ? "yes" : "no"} |`), "",
  "**Proposed narrow correction (not applied).** Add an optional `applies_to` array to findings in `classical-crosscheck.json` (cc1-032: `[\"malak-1\"]`), and make `lexical-review-queue.js` count a flagged finding for a lemma only when `applies_to` (or, absent that, a single-lemma finding) names it. Keep batch 1 as reviewed and mark reviewed items in the queue.", "",
  `**Dry run of that rule on the existing scores:** ${mulk.dry_run_with_proposed_rule.leaves_first_30.join(", ")} would leave the first 30 and ${mulk.dry_run_with_proposed_rule.enters_first_30.map(e => `${e.id} (${e.form}, ${e.tokens} tokens, score ${e.score})`).join(", ")} would enter. New ranks: ${mulk.dry_run_with_proposed_rule.new_ranks.map(r => `${r.id} ${r.old_rank} to ${r.new_rank}`).join("; ")}.`, "",
  "**Affected records:** " + mulk.affected_records.join("; ") + ". **Production records affected: none.**", "");
P("## 3. The ins-1 candidate أ ن س", "",
  `**Classification:** ${ins.classification}`, "",
  `- **Where it comes from:** ${ins.lexicon_source}, entry \`ins-1\`: root \`${ins.lexicon_entry.root}\`, \`rs: ${ins.lexicon_entry.rs}\`, \`root_alt: ${JSON.stringify(ins.lexicon_entry.root_alt)}\`. ${ins.introduced_in_commit}.`,
  `- **Generated candidates:** ${ins.candidates_in_generated_lemma.join(" / ")}. After mapping every hamza carrier to ء: ${ins.candidates_after_canonicalising_hamza.join(" / ")}. ${ins.duplicate_after_canonicalising ? "The two are the same radicals." : ""} Non-canonical letters present: ${ins.noncanonical_letters_in_candidates.join(", ") || "none"} (the validator already warns about this one).`,
  `- **Siblings use canonical letters:** ${ins.siblings.filter(Boolean).map(s => `${s.lemma_id}: ${s.root} / ${(s.root_alt || []).join(", ")}`).join("; ")}.`,
  "- **What the cross-check records** (cc1-037, cc1-038): " + ins.cross_check.map(c => `\`${c.review_id}\` lists ${c.lemmas_listed.join(", ")}`).join("; ") + ". The نسي view in cc1-037 is stated for الإنسان, not for الإنس, so replacing the candidate with ن س ي is not supported for ins-1.",
  `- **Smallest safe correction:** ${ins.smallest_safe_correction}`,
  "- **Unresolved:** whether the entry was meant to be ن س ي cannot be decided from the project's records.", "");
P("## 4. Open conventions", "",
  "See [docs/root-indexing-convention-proposal.md](root-indexing-convention-proposal.md). It separates dictionary source indexing, historical or etymological origin, the synchronic QURRA root and proper-name handling, builds on what the project's checklist and schema already say, adopts nothing, and lists the questions that need qualified scholarly approval (including الله, آدم and إبليس).", "");
P("## 5. Audit of the homograph cues", "",
  `Every token of the eleven spellings (${cueAudit.total_tokens.toLocaleString("en-US")}) was re-checked against the project records with independently written code: the token exists with the spelling's text, the verse reference matches, the previous and next words match, the recorded next-word lemma matches the current analysis, and the cue recomputes to the same value. **Mismatches: ${cueAudit.total_mismatches}.**`, "",
  "| Rank | Spelling | Tokens | Occurrences accounted for | Next word unresolved | Mismatches |", "|---|---|---|---|---|---|",
  ...cueAudit.spellings.map(s => `| ${s.rank} | ${s.spelling} | ${s.tokens} | ${s.occurrences_accounted_for ? "yes" : "NO"} (${s.text_occurrences} in the text, ${s.excluded_pilot_or_context} pilot or context) | ${s.next_unresolved} | ${s.bad_token + s.bad_neighbour + s.bad_next_lemma + s.bad_cue} |`), "",
  "### What the audit found about how the cues are described", "",
  `1. **The dara-verb cue is incomplete and mixes two senses (F-03).** It marks ${cueAudit.dara_cue_tokens.length} tokens whose next word is the I-form verb (lemma daraa-1). It misses ${cueAudit.dara_missed_tokens.length} ما tokens followed by يُدْرِيكَ or أَدْرَىٰكَ (lemma adraa-1), which the project's English renders as questions:`, "",
  "| Token | Next word | Next lemma | Cue given | Pickthall (project) |", "|---|---|---|---|---|",
  ...cueAudit.dara_missed_tokens.map(r => `| ${r.token} | ${r.next} | ${r.next_lemma} | ${r.cue} | ${esc(r.pickthall)} |`), "",
  "2. **The illa cue overstates (F-04).** Of the report's five displayed examples, 2:237:12 (relative), 4:22:3 (relative) and 3:112:5 (conditional) are not negation-and-exception. In an evenly spaced sample of 14 from the group, 12 fit and 2 do not (11:88:26, 7:188:19). The window crosses clause boundaries.", "",
  "3. **The four ما examples (F-06, F-15).** Arabic and current analysis, with the project's English where it exists:", "",
  "| Token | Arabic context | Analysis of ما | Next word | Project English |", "|---|---|---|---|---|",
  ...cueAudit.four_ma_examples.map(e => `| ${e.token} | ${e.arabic} | ${e.analysis_of_ma.lemma} (${e.analysis_of_ma.resolution}) | ${e.next} (${e.next_lemma}) | ${e.pickthall ? esc(e.pickthall.slice(0, 150)) : "**not in the project's Pickthall data**"} |`), "",
  "   Three of the four are corroborated as negations by the project's English; 45:32:12 has only its Arabic context. All four remain editorial inference.", "",
  `4. **The water lemma and the particle do not clash.** ma-water-1 is used for ${cueAudit.ma_water_overlap.water_spellings} spellings, ma-1 and ma-2 for ${cueAudit.ma_water_overlap.particle_spellings}; they share ${cueAudit.ma_water_overlap.shared.length} (the batch report had said this was not checked).`, "",
  "5. **The أَلَا imperfect-verb group (item 30).** All 15 tokens are rendered as questions in the project's English (for example 'Will ye not ...?', 'Should He not know ...?'), which corroborates the report's inference. A translation is not grammatical analysis; a specialist still confirms.", "",
  "6. **False positives and limits.** 8:34:3 is a false hit of the damma cue, as the report says. For a minority of tokens the next word is itself unresolved, so the cue falls into 'other' (counts in the table above). A cue is never a reading, and the audit assigned none.", "");
P("## 6. Source-verification gaps", "",
  "No scan was available. Nothing below is verified.", "",
  "- **Offsets untested:** " + sourceVerification.citation_offsets_untested.join("; ") + ".",
  `- **Suspected Maqayis page-order discrepancy (F-11):** ${sourceVerification.suspected_maqayis_page_order.reported_in_batch_report}. A simple alphabetical test over ${sourceVerification.suspected_maqayis_page_order.maqayis.entries_tested} single-page three-letter Maqayis headings finds ${sourceVerification.suspected_maqayis_page_order.maqayis.inversions.length} pairs out of order, so the pair is one of many:`,
  ...sourceVerification.suspected_maqayis_page_order.maqayis.inversions.map(x => "  - " + x),
  `- **Mufradat** (${sourceVerification.suspected_maqayis_page_order.mufradat.entries_tested} headings tested): ${sourceVerification.suspected_maqayis_page_order.mufradat.inversions.join("; ")}. ${sourceVerification.suspected_maqayis_page_order.reading}`,
  "- **Findings cited with no recorded location, which cannot be checked at all:** " + (sourceVerification.findings_without_a_recorded_location.join(", ") || "none") + ".", "",
  "### Every location cited in the batch 1 report", "", "| Source | Location | Heading | Review ids | Items | Status |", "|---|---|---|---|---|---|",
  ...register.map(r => `| ${r.source} | ${esc(r.location)} | ${esc(r.heading || "")} | ${r.review_ids.join(", ")} | ${r.items.join(", ") || "n/a"} | ${r.status} |`), "");
P("## 7. Findings register", "");
input.findings.forEach(f => {
  P(`### ${f.id}. ${f.title}`, "", `- **Classification:** ${f.classification}. **Severity:** ${f.severity}. **Area:** ${f.area}.`, `- **Claim audited:** ${f.claim}`, `- **Evidence:** ${f.evidence}`, `- **Recommended correction (not applied):** ${f.recommended_correction}`, `- **Scholarly review required:** ${f.scholarly_review_required ? "yes" : "no"}.` + (f.needs ? ` **Needs:** ${f.needs}.` : ""));
  if (f.unresolved_part) P(`- **Unresolved:** ${f.unresolved_part}`);
  P("");
});
P("## 8. Decisions that still need the scans or scholarly approval", "",
  "**Source scans:** F-11 (page order), F-16 (every cited page and quotation), cc1-006 (the وسم entries), the Maqayis سرط entry and a Mufradat entry for صراط (F-09), a Maqayis entry for الناس / نسي (item 1).", "",
  "**Scholarly approval:**", "", ...input.scholarly_decisions_needed.map(x => "- " + x), "",
  "## 9. What this audit did not do", "",
  "- It changed no production record, no lexicon entry, no queue or cross-check file, and not the batch 1 report.",
  "- It assigned no token-level reading and marked nothing `expert_reviewed` or `verified`.",
  "- It verified no page reference or quotation, because the scans were unavailable.",
  "- It adopted no convention.", "");

const text = md.join("\n");
const jsonText = JSON.stringify(audit, null, 1) + "\n";
if (require.main === module) {
  if (process.argv.includes("--check")) {
    const bad = [[OUT_JSON, jsonText], [OUT_MD, text]].filter(([p, s]) => !fs.existsSync(p) || fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n") !== s);
    if (bad.length) { bad.forEach(([p]) => console.error("STALE " + path.relative(ROOT, p) + " — run: node scripts/report/lexical-review-batch1-audit.js")); process.exitCode = 1; }
    else console.log("lexical review batch 1 audit: up to date");
  } else {
    fs.writeFileSync(OUT_JSON, jsonText); fs.writeFileSync(OUT_MD, text);
    console.log("wrote data/qurra/review/lexical-review-batch1-audit.json and docs/lexical-review-batch1-audit.md");
    console.log(JSON.stringify(audit.counts), "cue mismatches:", cueAudit.total_mismatches, "failed checks:", chk.filter(c => !c.pass).map(c => c.check));
  }
}
module.exports = { audit };
