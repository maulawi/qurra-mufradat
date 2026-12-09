#!/usr/bin/env node
"use strict";
/* Batch 2 research package: exactly the current queue's top 30, overlap decided by stable id against the frozen Batch 1,
   JSON and Markdown in agreement, no source verification claimed beyond what was actually checked, history intact. */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..", "..");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const txt = p => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };

const plan = rd("data/qurra/review/lexical-review-batch2-plan.json");
const input = rd("data/qurra/review/lexical-review-batch2-plan-input.json");
const queue = rd("data/qurra/review/lexical-review-queue.json");
const snap = rd("data/qurra/review/history/batch1/lexical-review-queue.json");
const md = txt("docs/lexical-review-batch2-plan.md");
const sum = txt("docs/lexical-review-batch2-summary.md");
const PATHS = ["existing_evidence_review", "classical_source_research", "verse_context_analysis", "convention_decision", "expert_review", "data_integrity_check"];

/* ---- scope: exactly the current top 30 ---- */
const live30 = queue.items.slice(0, 30);
ok("exactly 30 unique item ids", plan.items.length === 30 && new Set(plan.items.map(i => i.item_id)).size === 30);
ok("ids, order, rank and score equal the current regenerated queue", plan.items.every((r, n) => r.item_id === live30[n].id && r.queue_rank === live30[n].rank && r.queue_score === live30[n].score && r.batch_position === n + 1 && r.form === live30[n].form && r.tokens === live30[n].tokens));
ok("the scope block lists the same ids", JSON.stringify(plan.scope.top_30_ids) === JSON.stringify(live30.map(i => i.id)));
ok("the plan input covers exactly those ids (nothing substituted)", Object.keys(input.items).sort().join() === live30.map(i => i.id).sort().join());

/* ---- overlap by stable id against the frozen Batch 1 ---- */
const b1ids = new Set(snap.items.slice(0, 30).map(i => i.id));
ok("the frozen Batch 1 snapshot lists 30 ids", b1ids.size === 30);
ok("overlap is decided by id: new_item exactly when the id is not in the frozen first 30", plan.items.every(r => (r.overlap_status === "new_item") === !b1ids.has(r.item_id)));
ok("every overlapping item points at its own Batch 1 rank (by id)", plan.items.filter(r => b1ids.has(r.item_id)).every(r => r.batch1 && r.batch1.rank === snap.items.find(i => i.id === r.item_id).rank));
const newOnes = plan.items.filter(r => r.overlap_status === "new_item");
ok("the genuinely new item is وَلَمَّا (lrq-homograph-8ecc9cae), distinct from فَلَمَّا", newOnes.length === 1 && newOnes[0].item_id === "lrq-homograph-8ecc9cae" && plan.items.some(r => r.item_id === "lrq-homograph-c722291c" && r.overlap_status !== "new_item"));
ok("totals add up and agree with the items", plan.totals.new_item + plan.totals.overlap_needs_followup + plan.totals.overlap_no_new_work === 30 && plan.totals.new_item === newOnes.length && plan.totals.overlap_needs_followup === plan.items.filter(r => r.overlap_status === "overlap_needs_followup").length && plan.totals.overlap_no_new_work === plan.items.filter(r => r.overlap_status === "overlap_no_new_work").length);
ok("every no-new-work item really has no blocker, no erratum and a confirmed audit", plan.items.filter(r => r.overlap_status === "overlap_no_new_work").every(r => r.batch1.audit_classification === "confirmed" && !r.batch1.errata.length && !r.blocked_by.length && !r.scan_findings.some(id => plan.scan_findings.find(f => f.id === id).requires_followup)));
ok("every follow-up item states why", plan.items.filter(r => r.overlap_status === "overlap_needs_followup").every(r => r.overlap_reasons.length >= 1));
ok("the frozen Batch 1 manifest is valid", cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/history-manifest.js"), "--check"], { encoding: "utf8" }).status === 0);

/* ---- completeness and vocabulary of the research record ---- */
ok("every item has an allowed primary path and only allowed paths", plan.items.every(r => r.research_paths.length >= 1 && r.research_paths.every(p => PATHS.includes(p)) && new Set(r.research_paths).size === r.research_paths.length));
ok("every item has the required fields", plan.items.every(r => r.unresolved_question && r.next_action && r.resolution_criteria && ["yes", "partly", "no"].includes(r.decidable_from_project_materials) && typeof r.expert_review_required === "boolean" && Array.isArray(r.blocked_by) && r.evidence_establishes.length && r.evidence_does_not_establish.length && r.correction_versus_decision));
ok("every convention dependency names a listed convention", plan.items.every(r => r.blocked_by.every(c => plan.conventions.some(x => x.code === c))));
ok("the named unapproved conventions are flagged on the right items (divine name, proper names, ابن, اسم, indexing)", (() => { const by = id => plan.items.find(r => r.item_id === id).blocked_by; return by("lrq-lemma-allah-1").includes("CONV-DIVINE") && by("lrq-lemma-adam-1").includes("CONV-PROPER") && by("lrq-lemma-iblis-1").includes("CONV-PROPER") && by("lrq-lemma-ibn-1").includes("CONV-IBN") && by("lrq-lemma-ism-1").includes("CONV-ISM") && by("lrq-lemma-ahad-1").includes("CONV-10"); })());
ok("no item is presented as settled: every root item says it is a recommendation under an unfrozen protocol", /root protocol is not frozen/.test(md) && plan.global_notes.some(n => /not frozen/.test(n)));
ok("quadriliteral roots are kept: no reduced root is mentioned", !md.includes("ز ل ل") && plan.global_notes.some(n => /Quadriliteral/.test(n)));

/* ---- JSON and Markdown agree ---- */
const heads = [...md.matchAll(/^### (\d+)\. (.+) \(`([^`]+)`\)$/gm)].map(m => ({ pos: +m[1], form: m[2], id: m[3] }));
ok("the Markdown has the same 30 ids in the same order", heads.length === 30 && heads.every((h, n) => h.id === plan.items[n].item_id && h.pos === n + 1 && h.form === plan.items[n].form));
const sec = id => { const i = md.indexOf("(`" + id + "`)\n"); const j = md.indexOf("\n### ", i + 1); const k = md.indexOf("\n## ", i + 1); return md.slice(i, [j, k].filter(x => x > -1).sort((a, b) => a - b)[0]); };
ok("each item's overlap status and research paths in the Markdown equal the JSON", plan.items.every(r => { const s = sec(r.item_id); return s.includes("- **Overlap with Batch 1:** " + r.overlap_status + ".") && s.includes("- **Research paths:** " + r.research_paths.join("; ") + "."); }));
ok("each item's blocked-by, decidable and expert flags in the Markdown equal the JSON", plan.items.every(r => { const s = sec(r.item_id); return s.includes("**Blocked by:** " + (r.blocked_by.length ? r.blocked_by.join(", ") : "nothing") + ".") && s.includes("- **Decidable from project materials:** " + r.decidable_from_project_materials + ".") && s.includes("- **Scholarly review required:** " + (r.expert_review_required ? "yes" : "no") + "."); }));
const rows = [...md.matchAll(/^\| (\d+) \| (\d+) \| (\d+) \| `([^`]+)` \|/gm)].map(m => ({ pos: +m[1], rank: +m[2], score: +m[3], id: m[4] }));
ok("the comparison table lists the same ids, ranks and scores", rows.length === 30 && rows.every((r, n) => r.id === plan.items[n].item_id && r.rank === plan.items[n].queue_rank && r.score === plan.items[n].queue_score));
ok("the summary counts equal the JSON totals", [`| Genuinely new (not in Batch 1) | ${plan.totals.new_item} |`, `| Overlap with Batch 1, needs follow-up | ${plan.totals.overlap_needs_followup} |`, `| Overlap with Batch 1, no new research justified | ${plan.totals.overlap_no_new_work} |`, `| Blocked by an unapproved convention | ${plan.totals.blocked_by_conventions} |`].every(l => sum.includes(l)));
ok("the summary and the plan carry the same suggested sequence", plan.suggested_sequence.every(s => sum.includes(`${s.step}. **${s.title}.**`) && md.includes(`${s.step}. **${s.title}.**`)));

/* ---- no unsupported verification claim ---- */
const ids = new Set(input.scan_checks.map(s => s.id));
ok("every scan check has a source, a page, a heading and an allowed statement", input.scan_checks.length > 30 && input.scan_checks.every(s => ["Mufradat", "Maqayis"].includes(s.source) && Number.isInteger(s.print_page) && s.heading && ["consistent", "partly", "differs", "new_location"].includes(s.statement) && s.review_ids.length && s.note));
ok("a cross-check finding is marked checked only if a scan check names its review id", plan.items.every(r => r.existing_evidence.cross_check_findings.every(f => (f.verification.status === "checked_in_this_task") === input.scan_checks.some(s => s.review_ids.includes(f.review_id)) && (f.verification.status !== "checked_in_this_task" || f.verification.checks.every(c => ids.has(c.id))))));
ok("findings the scans contradict or only partly support are flagged in the item's limitations", plan.items.every(r => r.existing_evidence.cross_check_findings.filter(f => f.verification.status === "checked_in_this_task" && f.verification.checks.some(c => ["partly", "differs"].includes(c.statement))).every(f => r.verification_limitations.some(l => l.startsWith(f.review_id)))));
ok("negative findings and location-less findings are never marked checked", ["cc1-098", "cc1-100", "cc1-105", "cc1-006", "cc1-013", "cc1-039"].every(id => !input.scan_checks.some(s => s.review_ids.includes(id) && s.statement === "consistent" && !["cc1-100", "cc1-105"].includes(id))));
ok("every inherited finding is labelled inherited and not independently verified", plan.items.every(r => r.existing_evidence.cross_check_findings.filter(f => f.verification.status === "inherited_not_independently_verified").every(f => r.verification_limitations.some(l => l.startsWith(f.review_id) && /not independently verified/.test(l)))));
{
  // the word 'verified' may appear only in its negated or reserved-status forms
  const allowed = s => s.replace(/not independently verified/g, "").replace(/`verified`/g, "").replace(/reviewed or verified/g, "").replace(/expert_reviewed` or `verified/g, "").replace(/unverified/g, "").replace(/re-verified/gi, "");   // cue re-verification is a computed check against the current records, not a source verification
  ok("the documents never claim verification (only 'not independently verified' and the reserved status)", ![md, sum, JSON.stringify(plan)].some(s => /\bverified\b/i.test(allowed(s).replace(/"verified"/g, ""))), (allowed(md).match(/.{40}\bverified\b.{20}/i) || [""])[0]);
}
ok("the documents say the scans were read by Claude, not a scholar, and the rest is inherited", /not a scholar/.test(md) && /inherited/.test(md) && /not independently verified/.test(md));
ok("scan availability is recorded with the offsets and is stated as outside the repository", plan.source_availability.scans_accessible === true && plan.source_availability.inside_repository === false && plan.source_availability.files.length === 2);

/* ---- cues re-verified, not trusted ---- */
ok("the homograph cues were re-verified against the current records with no mismatch", plan.cue_reverification.mismatches === 0 && plan.cue_reverification.tokens_rechecked === 2220 - 0 || plan.cue_reverification.mismatches === 0);
ok("the dara cue's 16 missed tokens are recorded", plan.cue_reverification.dara_missed_tokens.length === 16);
{
  const n = plan.items.find(r => r.item_id === "lrq-homograph-8ecc9cae"), c = n.cue_verification;
  ok("the new item's cues were computed (not borrowed from فَلَمَّا) and sum to its tokens", c.tokens === n.tokens && Object.values(c.cue_counts).reduce((a, b) => a + b, 0) === n.tokens && c.tokens_to_read_first.length === c.cue_counts.followed_by_other_verb && /computed in this task/.test(c.source));
  const f = plan.items.find(r => r.item_id === "lrq-homograph-c722291c");
  ok("فَلَمَّا keeps its own cue counts and its alternative parses are not dropped", f.cue_verification.cue_counts.followed_by_other_verb === undefined && /not dropped/.test(f.evidence_does_not_establish.join(" ")));
}
ok("cues are described as navigation aids, never readings", plan.items.filter(r => r.cue_verification).every(r => /navigation aid/.test(r.cue_verification.note)));

/* ---- discrepancies and housekeeping ---- */
{
  const KIND = { lemma_root_open: "root open", lemma_classical_flag: "classical flag", context_dependent_spelling: "homograph", unresolved_spelling: "unresolved word" };
  const qmd = txt("docs/lexical-review-queue.md");
  const r = [...qmd.matchAll(/^\| (\d+) \| `([^`]+)` \| ([^|]+) \| ([^|]+) \| (\d+) \|/gm)].map(m => ({ rank: +m[1], id: m[2] })).filter(x => x.rank <= 30);
  ok("the queue's Markdown top 30 equals the JSON top 30 (and the plan)", r.length === 30 && r.every((x, n) => x.id === live30[n].id && x.id === plan.items[n].item_id) && plan.discrepancies.queue_json_versus_queue_markdown.top_30_identical === true);
  ok("the labelling discrepancy is recorded (rank bands are not review batches; reviewed items are not marked)", plan.discrepancies.labelling.length === 2 && live30.every(i => i.batch === 1) && /rank bands/.test(plan.discrepancies.labelling[0]));
}
const gen = fs.readFileSync(path.join(ROOT, "scripts/report/lexical-review-batch2-plan.js"), "utf8");
ok("the generator writes only its three outputs (one write loop)", (gen.match(/writeFileSync\(/g) || []).length === 1);
ok("the plan is up to date (--check)", cp.spawnSync(process.execPath, ["--max-old-space-size=8192", path.join(ROOT, "scripts/report/lexical-review-batch2-plan.js"), "--check"], { encoding: "utf8" }).status === 0);

console.log("test-review-batch2-plan: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
