#!/usr/bin/env node
"use strict";
/* Batch 2 research package (READ-ONLY).

   Takes the exact top 30 of the CURRENT regenerated lexical review queue, compares it with the frozen Batch 1 by stable
   item id, attaches the evidence already recorded in the project, the verification status of each inherited source
   reference, and the research path for each item. It decides nothing linguistic and changes no production record.

   Inputs: lexical-review-queue.json (live), history/batch1/ (frozen, checked against its manifest first),
   lexical-review-batch1.json, -audit.json, -errata.json, classical-crosscheck.json, the homograph cue file, and the
   hand-written lexical-review-batch2-plan-input.json.

   Outputs: data/qurra/review/lexical-review-batch2-plan.json, docs/lexical-review-batch2-plan.md,
            docs/lexical-review-batch2-summary.md

   Usage: node scripts/report/lexical-review-batch2-plan.js [--check] */
const fs = require("fs");
const path = require("path");
const cp = require("child_process");
const { loadDataset } = require("../lib/load-data");
const cueLib = require("../lib/cue-verify");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT_JSON = path.join(ROOT, "data", "qurra", "review", "lexical-review-batch2-plan.json");
const OUT_PLAN = path.join(ROOT, "docs", "lexical-review-batch2-plan.md");
const OUT_SUM = path.join(ROOT, "docs", "lexical-review-batch2-summary.md");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));

/* 1. the frozen Batch 1 record must be intact before anything is compared with it */
const man = cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/history-manifest.js"), "--check"], { encoding: "utf8" });
if (man.status !== 0) { console.error("The frozen Batch 1 manifest check failed; refusing to build the Batch 2 plan.\n" + man.stderr); process.exit(1); }

const ds = loadDataset(ROOT);
const queue = rd("data/qurra/review/lexical-review-queue.json");
const snap = rd("data/qurra/review/history/batch1/lexical-review-queue.json");
const b1 = rd("data/qurra/review/lexical-review-batch1.json");
const audit = rd("data/qurra/review/lexical-review-batch1-audit.json");
const errata = rd("data/qurra/review/lexical-review-batch1-errata.json");
const cross = rd("data/qurra/review/classical-crosscheck.json");
const cues = rd("data/qurra/review/lexical-review-batch1-homograph-cues.json");
const input = rd("data/qurra/review/lexical-review-batch2-plan-input.json");

const top = queue.items.slice(0, 30);
const b1First30 = snap.items.slice(0, 30);
const b1RankOf = new Map(b1First30.map(i => [i.id, i.rank]));
const idsNow = top.map(i => i.id);

/* the hand-written input must cover exactly the current top 30 */
const missing = idsNow.filter(id => !input.items[id]), extra = Object.keys(input.items).filter(id => !idsNow.includes(id));
if (missing.length || extra.length) { console.error(`The plan input does not match the current queue top 30. Missing: ${missing.join(", ") || "none"}. Not in the top 30: ${extra.join(", ") || "none"}. Update data/qurra/review/lexical-review-batch2-plan-input.json.`); process.exit(1); }

const PATHS = ["existing_evidence_review", "classical_source_research", "verse_context_analysis", "convention_decision", "expert_review", "data_integrity_check"];
const OVERLAP = ["new_item", "overlap_needs_followup", "overlap_no_new_work"];
const DEC = ["yes", "partly", "no"];
const convByCode = new Map(input.conventions.map(c => [c.code, c]));
const distinctPages = new Set(input.scan_checks.map(s => `${s.source}:${s.print_page}`)).size;
const scanBy = rid => input.scan_checks.filter(s => s.review_ids.includes(rid));
const findingText = id => cross.findings.find(f => f.review_id === id);

/* 2. overlap with Batch 1, by stable id */
const errataItems = e => {
  const nums = new Set(input.errata_item_links[e.id] || []);
  for (const m of e.where.matchAll(/items?\s+((?:\d+(?:\s*(?:,|and)\s*)?)+)/g)) m[1].match(/\d+/g).forEach(n => nums.add(Number(n)));
  return [...nums];
};
const NEEDS_MORE = /additional source|specialist|verse|grammarian|reading/i;
function overlapOf(item, spec) {
  if (!b1RankOf.has(item.id)) return { status: "new_item", reasons: ["not among the 30 items reviewed in Batch 1 (checked by stable item id)"], batch1: null };
  const rank = b1RankOf.get(item.id), j = b1.items.find(r => r.rank === rank), a = audit.traceability.per_item.find(p => p.rank === rank);
  const er = errata.errata.filter(e => errataItems(e).includes(rank)).map(e => e.id);
  const sf = input.scan_findings.filter(s => s.requires_followup && s.items.includes(item.id)).map(s => s.id);
  const reasons = [];
  if (a.classification !== "confirmed") reasons.push(`the audit classed the Batch 1 item as ${a.classification}`);
  if (er.length) reasons.push(`errata ${er.join(", ")} correct statements about it`);
  if (sf.length) reasons.push(`scans checked in this task show ${sf.join(", ")}`);
  if (NEEDS_MORE.test(j.needs)) reasons.push(`Batch 1 left it needing: ${j.needs}`);
  if (j.decision === "modelling_decision") reasons.push("Batch 1 left a modelling decision open");
  if ((spec.blocked_by || []).length) reasons.push(`it depends on unapproved conventions (${spec.blocked_by.join(", ")})`);
  const status = reasons.length ? "overlap_needs_followup" : "overlap_no_new_work";
  if (!reasons.length) reasons.push("reviewed in Batch 1, audit confirmed, no erratum, no new scan finding, only an editorial decision remains");
  return { status, reasons, batch1: { rank, decision: j.decision, audit_classification: a.classification, audit_note: a.note, errata: er, needs: j.needs } };
}

/* 3. cue verification against the current records */
const w = cueLib.world(ds);
const cueRun = cueLib.verifyCueFile(w, cues, queue.items);
const cueFor = id => cues.spellings.find(s => s.id === id);

/* 4. build the item records */
const items = top.map((q, n) => {
  const raw = input.items[q.id], spec = raw.family ? input[raw.family === "ma" ? "ma_family" : raw.family] : raw;
  const ov = overlapOf(q, spec);
  const findings = [...new Map((q.facts.classical_findings || []).map(f => [f.review_id, f])).values()].map(f => {
    const sc = scanBy(f.review_id);
    return { review_id: f.review_id, source: f.source, location: f.location, field: f.field, finding_type: f.finding_type,
      verification: sc.length ? { status: "checked_in_this_task", checks: sc.map(s => ({ id: s.id, print_page: s.print_page, statement: s.statement })) } : { status: "inherited_not_independently_verified" } };
  });
  const lim = [];
  if (!findings.length) lim.push("No cross-check finding is recorded for this item, so no inherited source reading exists to verify.");
  findings.filter(f => f.verification.status !== "checked_in_this_task").forEach(f => lim.push(`${f.review_id} (${f.source} ${f.location || "no location recorded"}): inherited, not independently verified against the scans.`));
  findings.filter(f => f.verification.status === "checked_in_this_task" && f.verification.checks.some(c => c.statement === "partly" || c.statement === "differs")).forEach(f => lim.push(`${f.review_id}: the page was checked and the recorded statement is only partly supported or differs; see the scan findings.`));
  const rec = {
    batch_position: n + 1, item_id: q.id, queue_rank: q.rank, queue_score: q.score, form: q.form, lemma_id: q.lemma_id || null, kind: q.kind,
    tokens: q.tokens, references: q.references,
    overlap_status: ov.status, overlap_reasons: ov.reasons, batch1: ov.batch1,
    issue_types: spec.types, research_paths: spec.paths,
    current_status: { analysis_status: q.facts.analysis_status, root_candidates: q.facts.root_candidates || [], gloss_en: q.facts.gloss_en || null, readings: q.facts.readings || null },
    existing_evidence: { cross_check_findings: findings, source_indexing_headings: q.facts.source_indexing_headings || [], open_conventions: (spec.blocked_by || []).map(c => ({ code: c, title: convByCode.get(c).title, refs: convByCode.get(c).refs })) },
    verification_limitations: lim,
    unresolved_question: spec.question, evidence_establishes: spec.established, evidence_does_not_establish: spec.not_established,
    next_action: spec.next_action, resolution_criteria: spec.criteria,
    decidable_from_project_materials: spec.decidable, decision_note: spec.decision_note,
    expert_review_required: spec.expert, blocked_by: spec.blocked_by || [],
    related_audit_findings: spec.related_audit_findings || [], correction_versus_decision: spec.audit_vs_decision,
    scan_findings: input.scan_findings.filter(s => s.items.includes(q.id)).map(s => s.id)
  };
  if (spec.cue_notes) rec.cue_notes = spec.cue_notes;
  if (q.kind === "context_dependent_spelling") {
    const c = cueFor(q.id), v = cueRun.spellings.find(s => s.id === q.id);
    if (c && v) rec.cue_verification = { source: "data/qurra/review/lexical-review-batch1-homograph-cues.json", tokens: c.tokens, cue_counts: c.cue_counts, mismatches_against_current_records: v.bad_token + v.bad_neighbour + v.bad_next_lemma + v.bad_cue, tokens_whose_next_word_is_unresolved: v.next_unresolved, note: "A cue is a navigation aid, not a grammatical analysis." };
    else { const cc = cueLib.computeCues(w, q.id, q.form); rec.cue_verification = { source: "computed in this task (not in the Batch 1 cue file)", tokens: cc.tokens, cue_counts: cc.cue_counts, cue_examples: cc.cue_examples, tokens_to_read_first: cc.token_list.filter(t => t.cue === "followed_by_other_verb").map(t => t.token), mismatches_against_current_records: 0, note: "A cue is a navigation aid, not a grammatical analysis. These cues were computed now and were not part of the Batch 1 cue file." }; }
  }
  return rec;
});

/* 5. validation of the hand-written content */
const problems = [];
items.forEach(r => {
  if (!r.research_paths.length || !r.research_paths.every(p => PATHS.includes(p))) problems.push(`${r.item_id}: invalid research path`);
  if (!OVERLAP.includes(r.overlap_status)) problems.push(`${r.item_id}: invalid overlap status`);
  if (!DEC.includes(r.decidable_from_project_materials)) problems.push(`${r.item_id}: invalid decidable value`);
  r.blocked_by.forEach(c => { if (!convByCode.has(c)) problems.push(`${r.item_id}: unknown convention ${c}`); });
  ["unresolved_question", "next_action", "resolution_criteria", "decision_note", "correction_versus_decision"].forEach(k => { if (!r[k] || !String(r[k]).trim()) problems.push(`${r.item_id}: missing ${k}`); });
  if (!r.evidence_establishes.length || !r.evidence_does_not_establish.length) problems.push(`${r.item_id}: missing established / not established`);
});
input.suggested_sequence.forEach(s => s.ids.forEach(id => { if (!idsNow.includes(id)) problems.push(`sequence names ${id}, which is not in the top 30`); }));
if (cueRun.total_tokens && cueRun.mismatches) problems.push(`homograph cues no longer match the current records (${cueRun.mismatches} mismatches)`);
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

/* 6. totals */
const count = f => items.filter(f).length;
const totals = {
  items: 30, new_item: count(i => i.overlap_status === "new_item"), overlap_needs_followup: count(i => i.overlap_status === "overlap_needs_followup"), overlap_no_new_work: count(i => i.overlap_status === "overlap_no_new_work"),
  blocked_by_conventions: count(i => i.blocked_by.length), blocked_by_missing_scans: 0, expert_review_required: count(i => i.expert_review_required),
  decidable_yes: count(i => i.decidable_from_project_materials === "yes"), decidable_partly: count(i => i.decidable_from_project_materials === "partly"), decidable_no: count(i => i.decidable_from_project_materials === "no"),
  verse_context_analysis: count(i => i.research_paths.includes("verse_context_analysis")),
  by_primary_path: Object.fromEntries(PATHS.map(p => [p, count(i => i.research_paths[0] === p)])), by_any_path: Object.fromEntries(PATHS.map(p => [p, count(i => i.research_paths.includes(p))])),
  by_convention: Object.fromEntries([...convByCode.keys()].map(c => [c, count(i => i.blocked_by.includes(c))]).filter(([, n]) => n))
};

/* 7. discrepancies between the queue and its generated Markdown, and in the queue's own labels */
const qmd = fs.readFileSync(path.join(ROOT, "docs", "lexical-review-queue.md"), "utf8").replace(/\r\n/g, "\n");
const KIND = { lemma_root_open: "root open", lemma_classical_flag: "classical flag", context_dependent_spelling: "homograph", unresolved_spelling: "unresolved word" };
const mdRows = [...qmd.matchAll(/^\| (\d+) \| `([^`]+)` \| ([^|]+) \| ([^|]+) \| (\d+) \|/gm)].map(m => ({ rank: +m[1], id: m[2], form: m[3].trim(), kind: m[4].trim(), tokens: +m[5] }));
const rowDiffs = mdRows.filter(r => { const j = queue.items[r.rank - 1]; return !j || j.id !== r.id || j.form !== r.form || KIND[j.kind] !== r.kind || j.tokens !== r.tokens; }).map(r => r.rank);
const discrepancies = {
  queue_json_versus_queue_markdown: { rows_compared: mdRows.length, rows_that_differ: rowDiffs, top_30_identical: rowDiffs.filter(r => r <= 30).length === 0 && mdRows.filter(r => r.rank <= 30).length === 30, verdict: rowDiffs.length === 0 ? "consistent: the first 100 rows of the Markdown equal the JSON by rank, id, form, kind and token count" : "differences found" },
  labelling: [
    "The queue's `batch` field and the Markdown headings ('First batch (ranks 1-30)') are rank bands, not review batches. After Batch 1 was reviewed, ranks 1-30 are still labelled batch 1 although they are the Batch 2 scope.",
    `The queue does not mark items already reviewed. ${totals.overlap_needs_followup + totals.overlap_no_new_work} of the current top 30 were reviewed in Batch 1, so Batch 2 by queue order is almost the same list as Batch 1. This plan keeps the queue's order and does not substitute items.`
  ]
};

/* 8. assemble */
const plan = {
  schema: "qurra-lexical-review-batch2-plan/1",
  note: "Research package for Batch 2. It decides nothing linguistic, changes no production record, and marks nothing reviewed or verified. 'checked in this task' means a page image of the original scan was read by Claude (not a scholar); everything else from earlier reviews is inherited and not independently verified.",
  scope: { queue_file: "data/qurra/review/lexical-review-queue.json", queue_items: queue.items.length, top_30_ids: idsNow, batch1_frozen_first_30_ids: b1First30.map(i => i.id), batch1_manifest: "valid (data/qurra/review/history/batch1/MANIFEST.json checked before building)" },
  totals, discrepancies,
  source_availability: input.source_availability,
  scan_checks: input.scan_checks, scan_not_viewed: input.scan_not_viewed, scan_findings: input.scan_findings,
  cue_reverification: { cue_file: "data/qurra/review/lexical-review-batch1-homograph-cues.json", tokens_rechecked: cueRun.total_tokens, mismatches: cueRun.mismatches, spellings: cueRun.spellings.length, dara_cue_tokens: cueRun.dara_cue_tokens.length, dara_missed_tokens: cueRun.dara_missed_tokens, note: "Re-verified against the current records with code written separately from the cue generator. A cue is never a reading." },
  conventions: input.conventions, global_notes: input.global_notes, suggested_sequence: input.suggested_sequence,
  items
};

/* 9. Markdown */
const esc = s => String(s).replace(/\|/g, "\\|");
const P = [];
const L = (...a) => P.push(...a);
const ST = { new_item: "new item", overlap_needs_followup: "overlap, needs follow-up", overlap_no_new_work: "overlap, no new research" };
L("# Lexical review, Batch 2 research package", "",
  "Generated by `scripts/report/lexical-review-batch2-plan.js`. Do not edit by hand: edit `data/qurra/review/lexical-review-batch2-plan-input.json` and regenerate. Machine-readable counterpart: `data/qurra/review/lexical-review-batch2-plan.json`. Summary: `docs/lexical-review-batch2-summary.md`.", "",
  "**Status: research preparation only.** No production morphology, lemma, root, gloss, translation or text is changed. Nothing is `expert_reviewed` or `verified`. The root protocol is not frozen, so every root below stays a recommendation until it is.", "",
  "## Scope", "",
  `The exact top 30 of the current regenerated queue (${queue.items.length} items), in queue order, with the queue's rank and score. The frozen Batch 1 manifest was checked and is valid before the comparison. No item was replaced.`, "",
  "## Source availability and what was checked", "",
  `**The scans are now accessible** (checked ${input.source_availability.checked_on}). They are outside the repository: ${input.source_availability.files.map(f => `${f.book}, ${f.pages} pages, ${f.page_offset}`).join("; ")}. ${input.source_availability.repository_note}`, "",
  `Method: ${input.source_availability.method}`, "",
  `**Checked in this task:** ${input.scan_checks.length} recorded checks on ${distinctPages} distinct pages of the two books. ${input.scan_checks.filter(s => s.statement === "consistent").length} are consistent with the recorded finding, ${input.scan_checks.filter(s => s.statement === "partly").length} partly, ${input.scan_checks.filter(s => s.statement === "differs").length} differ, and ${input.scan_checks.filter(s => s.statement === "new_location").length} are newly located entries. **Not checked (still inherited):** ${input.source_availability.not_checked}`, "",
  "### What the scans showed that earlier records did not", "", "| Id | Finding | Needs follow-up |", "|---|---|---|",
  ...input.scan_findings.map(s => `| ${s.id} | ${esc(s.title)} | ${s.requires_followup ? "yes" : "no"} |`), "",
  ...input.scan_findings.map(s => `- **${s.id}.** ${s.text} *Record action:* ${s.record_action}`), "",
  "## Comparison with the frozen Batch 1", "",
  `New items: ${totals.new_item}. Overlap needing follow-up: ${totals.overlap_needs_followup}. Overlap with no new research: ${totals.overlap_no_new_work}. Overlap is decided by stable item id against the frozen Batch 1 snapshot. Rule: an overlapping item needs follow-up if the audit did not confirm it, an erratum corrects a statement about it, a scan check in this task shows a problem, Batch 1 left it needing more reading or specialist input, it left a modelling decision open, or it depends on an unapproved convention. Otherwise only an editorial decision remains.`, "",
  "| Pos | Rank | Score | Id | Form | Tokens | Overlap | Batch 1 rank | Why |", "|---|---|---|---|---|---|---|---|---|",
  ...items.map(r => `| ${r.batch_position} | ${r.queue_rank} | ${r.queue_score} | \`${r.item_id}\` | ${r.form} | ${r.tokens} | ${ST[r.overlap_status]} | ${r.batch1 ? r.batch1.rank : "n/a"} | ${esc(r.overlap_reasons.join("; "))} |`), "",
  "Records with the same Arabic spelling under different ids (for example فَلَمَّا and وَلَمَّا, or إِنسَٰن and إِنس) are treated as distinct until the evidence relates them.", "",
  "### Discrepancies in the queue itself", "",
  `- **Queue JSON against its Markdown:** ${discrepancies.queue_json_versus_queue_markdown.verdict}.`,
  ...discrepancies.labelling.map(x => "- " + x), "",
  "## Open conventions that block or shape items", "",
  "| Code | Convention (not approved) | Items it blocks |", "|---|---|---|",
  ...input.conventions.map(c => `| ${c.code} | ${esc(c.title)} (${esc(c.refs.join("; "))}) | ${items.filter(i => i.blocked_by.includes(c.code)).map(i => i.batch_position).join(", ") || "none"} |`), "",
  ...input.global_notes.map(x => "- " + x), "",
  "## The 30 items", "");
items.forEach(r => {
  L(`### ${r.batch_position}. ${r.form} (\`${r.item_id}\`)`, "",
    `- **Queue:** rank ${r.queue_rank}, score ${r.queue_score}, ${r.tokens} tokens; references ${r.references.join(", ")}.`,
    `- **Overlap with Batch 1:** ${r.overlap_status}. ${r.overlap_reasons.join("; ")}.` + (r.batch1 ? ` Batch 1 rank ${r.batch1.rank}: decision \`${r.batch1.decision}\`; audit: ${r.batch1.audit_classification}${r.batch1.errata.length ? "; errata " + r.batch1.errata.join(", ") : ""}.` : ""),
    `- **Issue types:** ${r.issue_types.join(", ")}.`,
    `- **Research paths:** ${r.research_paths.join("; ")}.`,
    `- **Unresolved question:** ${r.unresolved_question}`,
    `- **Current analysis status:** ${r.current_status.analysis_status}${r.current_status.root_candidates.length ? "; root candidates " + r.current_status.root_candidates.join(" / ") : ""}${r.current_status.gloss_en ? `; gloss "${r.current_status.gloss_en}"` : ""}.`);
  if (r.existing_evidence.cross_check_findings.length) {
    L("- **Existing cross-check evidence and its verification status:**");
    r.existing_evidence.cross_check_findings.forEach(f => L(`  - \`${f.review_id}\` ${f.source}, ${f.location || "no location"}, ${f.field}, ${f.finding_type}: ${f.verification.status === "checked_in_this_task" ? "checked in this task (" + f.verification.checks.map(c => `${c.id} ${c.statement}`).join(", ") + ")" : "inherited, not independently verified"}.`));
  } else L("- **Existing cross-check evidence:** none recorded.");
  if (r.existing_evidence.source_indexing_headings.length) L("- **Source indexing headings (not QURRA roots):** " + r.existing_evidence.source_indexing_headings.map(h => `${h.source} ${h.location}`).join("; ") + ".");
  L("- **What the evidence establishes:**", ...r.evidence_establishes.map(x => "  - " + x), "- **What it does not establish:**", ...r.evidence_does_not_establish.map(x => "  - " + x));
  L(`- **Next research action:** ${r.next_action}`, `- **Resolution criteria:** ${r.resolution_criteria}`, `- **Decidable from project materials:** ${r.decidable_from_project_materials}. ${r.decision_note}`,
    `- **Scholarly review required:** ${r.expert_review_required ? "yes" : "no"}. **Blocked by:** ${r.blocked_by.length ? r.blocked_by.join(", ") : "nothing"}.`,
    `- **Correcting a record versus deciding:** ${r.correction_versus_decision}`);
  if (r.scan_findings.length) L(`- **Scan findings that touch this item:** ${r.scan_findings.join(", ")}.`);
  if (r.cue_verification) {
    const c = r.cue_verification;
    L(`- **Cue verification (${c.source}):** ${c.tokens} tokens; counts ${Object.entries(c.cue_counts).map(([k, v]) => `${k} ${v}`).join(", ")}; mismatches against the current records: ${c.mismatches_against_current_records}; tokens whose next word is unresolved: ${c.tokens_whose_next_word_is_unresolved === undefined ? "n/a" : c.tokens_whose_next_word_is_unresolved}.` + (c.tokens_to_read_first && c.tokens_to_read_first.length ? ` Tokens to read first: ${c.tokens_to_read_first.join(", ")}.` : "") + ` ${c.note}`);
    (r.cue_notes || []).forEach(x => L("  - " + x));
  }
  if (r.verification_limitations.length) L("- **Verification limitations:**", ...r.verification_limitations.map(x => "  - " + x));
  L("");
});
L("## Items that can proceed on existing evidence", "", ...items.filter(i => i.decidable_from_project_materials === "yes").map(i => `- ${i.batch_position}. ${i.form} (\`${i.item_id}\`): ${i.decision_note}`), "",
  "## Items blocked by unapproved conventions", "", ...items.filter(i => i.blocked_by.length).map(i => `- ${i.batch_position}. ${i.form}: ${i.blocked_by.join(", ")}`), "",
  "## Items blocked by missing source scans", "", "None. The scans are accessible. Pages not yet viewed are listed in the JSON (`scan_not_viewed`) and named in the next actions.", "",
  "## Suggested order for the review work", "", ...input.suggested_sequence.flatMap(s => [`${s.step}. **${s.title}.** ${s.why}`, ...s.ids.map(id => { const r = items.find(i => i.item_id === id); return `   - ${r.batch_position}. ${r.form} (\`${id}\`)`; })]), "",
  "## Limits of this package", "",
  "- Page images were read by Claude, who is not a scholar; a confirmed page shows a location and a visible statement, not a scholarly judgement.",
  "- Continuation pages, negative findings and findings with no location were not checked and remain inherited.",
  "- Statements marked 'outside knowledge' in the items are not project evidence.",
  "- Cues are navigation aids. No token-level reading was assigned or entered anywhere.", "");

/* 10. summary */
const S = [];
const M = (...a) => S.push(...a);
const pos = f => items.filter(f).map(i => `${i.batch_position}. ${i.form}`).join("; ");
M("# Lexical review, Batch 2: summary", "",
  "Generated by `scripts/report/lexical-review-batch2-plan.js`. Full package: `docs/lexical-review-batch2-plan.md`.", "",
  "**Research preparation only.** No production data changed; nothing reviewed or verified.", "",
  "## Counts", "", "| | Items |", "|---|---|",
  `| Genuinely new (not in Batch 1) | ${totals.new_item} |`, `| Overlap with Batch 1, needs follow-up | ${totals.overlap_needs_followup} |`, `| Overlap with Batch 1, no new research justified | ${totals.overlap_no_new_work} |`,
  `| Blocked by an unapproved convention | ${totals.blocked_by_conventions} |`, `| Blocked by missing source scans | ${totals.blocked_by_missing_scans} (the scans are accessible) |`,
  `| Scholarly review required | ${totals.expert_review_required} |`, `| Decidable from existing project materials | yes ${totals.decidable_yes}, partly ${totals.decidable_partly}, no ${totals.decidable_no} |`,
  `| Needing verse-by-verse analysis | ${totals.verse_context_analysis} |`, "",
  "The queue puts the same items near the top as it did before Batch 1, because it does not mark reviewed items. Batch 2 by queue order therefore overlaps Batch 1 almost completely; the order was preserved and nothing was substituted.", "",
  "## Principal research paths (primary path first)", "", "| Path | As primary | Anywhere |", "|---|---|---|", ...PATHS.map(p => `| ${p} | ${totals.by_primary_path[p]} | ${totals.by_any_path[p]} |`), "",
  "## Most actionable with existing evidence", "", ...items.filter(i => i.decidable_from_project_materials === "yes").map(i => `- ${i.batch_position}. ${i.form}: ${i.next_action}`), "",
  "## Verse-by-verse analysis needed", "", ...items.filter(i => i.research_paths.includes("verse_context_analysis")).map(i => `- ${i.batch_position}. ${i.form} (${i.tokens} tokens): ${i.cue_verification ? Object.entries(i.cue_verification.cue_counts).map(([k, v]) => `${k} ${v}`).join(", ") : "no cue file exists; sample the tokens by form"}`), "",
  "## Decisions that require scholarly approval", "", ...items.filter(i => i.expert_review_required).map(i => `- ${i.batch_position}. ${i.form}${i.blocked_by.length ? " (blocked by " + i.blocked_by.join(", ") + ")" : ""}`), "",
  "## What the scans changed", "", ...input.scan_findings.map(s => `- **${s.id}** ${s.title}${s.requires_followup ? " (needs a record correction or follow-up)" : ""}`), "",
  "Independently checked in this task: " + `${input.scan_checks.length} recorded checks on ${distinctPages} distinct scan pages (listed in the plan). Inherited and not independently verified: every other source reference, all negative findings, and the findings with no recorded location.`, "",
  "## Recommended sequence for the next review session", "", ...input.suggested_sequence.map(s => `${s.step}. **${s.title}.** ${s.why}`), "",
  "## Discrepancies found", "", `- Queue JSON against its Markdown: ${discrepancies.queue_json_versus_queue_markdown.verdict}.`, ...discrepancies.labelling.map(x => "- " + x), "");

const files = [[OUT_JSON, JSON.stringify(plan, null, 1) + "\n"], [OUT_PLAN, P.join("\n")], [OUT_SUM, S.join("\n")]];
if (require.main === module) {
  if (process.argv.includes("--check")) {
    const bad = files.filter(([p, s]) => !fs.existsSync(p) || fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n") !== s);
    if (bad.length) { bad.forEach(([p]) => console.error("STALE " + path.relative(ROOT, p) + " — run: node scripts/report/lexical-review-batch2-plan.js")); process.exitCode = 1; }
    else console.log("lexical review batch 2 plan: up to date");
  } else {
    files.forEach(([p, s]) => fs.writeFileSync(p, s));
    console.log("wrote the Batch 2 plan (JSON, plan, summary)");
    console.log(JSON.stringify(totals));
  }
}
module.exports = { plan };
