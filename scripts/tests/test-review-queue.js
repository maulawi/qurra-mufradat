#!/usr/bin/env node
"use strict";
/* The lexical review queue is read-only preparation: well formed, ranked, faithful to the project's own files,
   and incapable of changing or implying a root assignment. */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..", "..");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };

const q = rd("data/qurra/review/lexical-review-queue.json");
const md = fs.readFileSync(path.join(ROOT, "docs/lexical-review-queue.md"), "utf8");
const cross = rd("data/qurra/review/classical-crosscheck.json");
const lemmas = new Map([...rd("data/qurra/lemmas.json").lemmas, ...rd("data/qurra/generated/lemmas.json").lemmas].map(l => [l.lemma_id, l]));
const KINDS = new Set(["lemma_root_open", "lemma_classical_flag", "context_dependent_spelling", "unresolved_spelling"]);

ok("schema and read-only note are present", q.schema === "qurra-lexical-review-queue/1" && /Nothing here changes/.test(q.note) && /never a QURRA root assignment/.test(q.note));
ok("the queue is not empty and is ranked 1..n in descending score", q.items.length > 100 && q.items.every((it, i) => it.rank === i + 1 && (i === 0 || q.items[i - 1].score >= it.score)));
ok("ids are unique and stable-looking", new Set(q.items.map(i => i.id)).size === q.items.length && q.items.every(i => /^lrq-(lemma|homograph|spell)-/.test(i.id)));
ok("every item has form, kind, tokens, references, facts, question, recommendation, needs", q.items.every(i => i.form && KINDS.has(i.kind) && i.tokens > 0 && i.references.length && i.facts && i.facts.analysis_status && i.question.length && i.recommendation.length && i.needs));
ok("batches: 30 / 70 / rest", q.items.filter(i => i.batch === 1).length === 30 && q.items.filter(i => i.batch === 2).length === 70);

// facts come from the project's own files
const withFindings = q.items.filter(i => i.facts.classical_findings.length);
ok("recorded classical findings match the cross-check file (review id, field, finding type)", withFindings.length > 20 && withFindings.every(i => i.facts.classical_findings.every(e => { const f = cross.findings.find(x => x.review_id === e.review_id); return f && f.field === e.field && f.finding_type === e.finding_type && f.source_location === e.location; })));
ok("no finding is invented: every cited lemma-level finding names the item's lemma", q.items.filter(i => i.lemma_id).every(i => i.facts.classical_findings.every(e => [].concat(cross.findings.find(x => x.review_id === e.review_id).lemma_id).includes(i.lemma_id))));
const sirat = q.items.find(i => i.lemma_id === "sirat-1"), nas = q.items.find(i => i.lemma_id === "nas-1");
ok("the flagged classical cases are queued (nas, sirat, malak, nisa)", !!sirat && !!nas && q.items.some(i => i.lemma_id === "malak-1") && q.items.some(i => i.lemma_id === "nisa-1"));
ok("disputed pilot roots are queued with their candidates unchanged", ["ahad-1", "shaytan-1", "ism-1", "aya-1"].every(id => { const i = q.items.find(x => x.lemma_id === id); const l = lemmas.get(id); return i && JSON.stringify(i.facts.root_candidates) === JSON.stringify(l.root.candidates) && l.root.status === "disputed"; }));
ok("the four-radical candidates stay four-radical in the queue", ["zalzala-1", "waswas-1", "damdama-1"].every(id => { const i = q.items.find(x => x.lemma_id === id); return !i || i.facts.root_candidates.some(c => c.split(" ").length === 4); }) && !JSON.stringify(q).includes('"ز ل ل"') || q.items.filter(i => i.lemma_id === "zalzala-1").every(i => i.facts.root_candidates.includes("ز ل ز ل")));
ok("token frequencies are positive integers; allah-1 is the most frequent open-root lemma", q.items.every(i => Number.isInteger(i.tokens)) && q.items.filter(i => i.kind === "lemma_root_open").sort((a, b) => b.tokens - a.tokens)[0].lemma_id === "allah-1");
ok("homograph items list their readings, and the spelling defaults are not altered (ma stays ma-2 by default)", (() => { const h = q.items.find(i => i.form === "مَا" && i.kind === "context_dependent_spelling"); return h && h.facts.readings[0].lemma_id === "ma-2" && h.facts.readings.some(r => r.lemma_id === "ma-1"); })());

// methodology guards
const text = JSON.stringify(q) + md;
ok("nothing is marked expert_reviewed or verified", !/expert_reviewed|"verified"/.test(JSON.stringify(q.items)) && !/\bverified\b/i.test(md.replace(/nothing is `expert_reviewed` or `verified`/i, "").replace(/`verified`/g, "")));
ok("the queue never recommends assigning a root or merging lemmas", q.items.every(i => !/assign (a|the) root|set the root|merge (the )?lemma/i.test(i.recommendation.join(" "))));
ok("dictionary headings are labelled source indexing, not roots", /source indexing/i.test(md) && q.items.some(i => i.facts.source_indexing_headings && i.facts.source_indexing_headings.length) && q.items.filter(i => i.facts.source_indexing_headings).every(i => /not QURRA root/i.test(i.facts.source_indexing_note)));
ok("facts, questions and recommendations are kept apart in the document", /\*\*Fact, status/.test(md) && /\*\*Unresolved question/.test(md) && /\*\*Recommendation/.test(md));
ok("the document states its limits and gaps", /Gaps in the evidence/.test(md) && /preparation only/i.test(md));

// production data untouched by the queue: it only reads, and its totals agree with the dataset
ok("totals agree with the text (77,441 tokens)", q.totals.tokens === 77441 && q.totals.unresolved_spellings_total === 1419);
ok("the generator writes only the two review files", (() => { const s = fs.readFileSync(path.join(ROOT, "scripts/report/lexical-review-queue.js"), "utf8"); const w = s.match(/writeFileSync\([^)]*\)/g) || []; return w.length === 1 && /for \(const \[p, s\] of files\)/.test(s); })());
const chk = cp.spawnSync(process.execPath, ["--max-old-space-size=8192", path.join(ROOT, "scripts/report/lexical-review-queue.js"), "--check"], { encoding: "utf8" });
ok("generated files are up to date (--check)", chk.status === 0, (chk.stderr || "").slice(0, 200));


/* ---- finding scope (applies_to): a family-level finding counts only for the lemmas it names ---- */
{
  const { appliesTo, listedLemmas } = require("../lib/finding-scope");
  ok("rule: a finding with applies_to counts only for the lemmas it names", appliesTo({ lemma_id: ["a", "b", "c"], applies_to: ["a"] }, "a") && !appliesTo({ lemma_id: ["a", "b", "c"], applies_to: ["a"] }, "b"));
  ok("rule: a finding without applies_to counts for every lemma it lists (original behaviour)", ["a", "b", "c"].every(l => appliesTo({ lemma_id: ["a", "b", "c"] }, l)) && !appliesTo({ lemma_id: ["a", "b"] }, "z"));
  ok("rule: a string lemma_id and an empty applies_to behave", appliesTo({ lemma_id: "a" }, "a") && !appliesTo({ lemma_id: "a", applies_to: [] }, "a") && listedLemmas({ lemma_id: "a" }).join() === "a" && listedLemmas({}).length === 0);
  const ccAll = cross.findings;
  ok("only cc1-032 has an applies_to, and it names malak-1 only (no other scope was inferred)", ccAll.filter(f => f.applies_to !== undefined).map(f => f.review_id).join() === "cc1-032" && JSON.stringify(ccAll.find(f => f.review_id === "cc1-032").applies_to) === JSON.stringify(["malak-1"]));
  const FL = new Set(["POSSIBLE_CORRECTION", "SOURCE_AMBIGUOUS", "DISAGREES"]);
  const byId = id => q.items.find(i => i.id === "lrq-lemma-" + id);
  ok("mulk-1, malik-1 and malik-2 are no longer queued because of cc1-032", !byId("mulk-1") && !byId("malik-1") && !byId("malik-2"));
  const mal = byId("malak-1");
  ok("malak-1 keeps the classical flag and cc1-032 in its evidence", !!mal && mal.score_components.classical_flag > 0 && mal.facts.classical_findings.some(e => e.review_id === "cc1-032"));
  ok("every classical-flag item has a flagged finding that applies to it", q.items.filter(i => i.score_components && i.score_components.classical_flag).every(i => i.facts.classical_findings.some(e => { const f = ccAll.find(x => x.review_id === e.review_id); return FL.has(f.finding_type) && appliesTo(f, i.lemma_id); })));
  ok("findings without applies_to still flag their lemma (nas-1 via cc1-036, sirat-1 via cc1-137)", byId("nas-1").score_components.classical_flag > 0 && byId("sirat-1").score_components.classical_flag > 0);
  // against the frozen snapshot the queue was chosen from: only classical-flag-only items may have left, and no score changed
  const snap = JSON.parse(fs.readFileSync(path.join(ROOT, "data/qurra/review/history/batch1/lexical-review-queue.json"), "utf8"));
  const gone = snap.items.filter(s => !q.items.some(i => i.id === s.id));
  ok("every item that left the queue since the snapshot was a classical-flag-only item whose flag no longer applies", gone.length >= 1 && gone.every(s => s.kind === "lemma_classical_flag" && !ccAll.some(f => FL.has(f.finding_type) && listedLemmasOf(f).includes(s.lemma_id) && appliesTo(f, s.lemma_id))));
  ok("no item was added and no remaining item's score changed", q.items.every(i => { const s = snap.items.find(x => x.id === i.id); return s && s.score === i.score; }));
  ok("the first 30 are read from the live queue (no membership is hard-coded here)", q.items.slice(0, 30).every((i, n) => i.rank === n + 1));
  function listedLemmasOf(f) { return listedLemmas(f); }
}

console.log(`test-review-queue: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
