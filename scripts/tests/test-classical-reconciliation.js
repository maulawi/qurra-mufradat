#!/usr/bin/env node
"use strict";
/* Classical source reconciliation 1: the corrections are addenda, not edits; the ledger is precise about pages and
   editions; nothing is claimed beyond what was read; history and production are untouched. */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..", "..");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const txt = p => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };

const rec = rd("data/qurra/review/classical-source-reconciliation.json");
const cross = rd("data/qurra/review/classical-crosscheck.json");
const md = txt("docs/classical-source-reconciliation.md");
const byId = new Map(cross.findings.map(f => [f.review_id, f]));

/* ---- sources and editions ---- */
const maq = rec.sources.find(s => s.source_id === "SRC-CLASSICAL-MAQAYIS"), muf = rec.sources.find(s => s.source_id === "SRC-CLASSICAL-MUFRADAT");
ok("the Maqayis edition is established from the title and copyright pages (publisher, editors, printing)", maq.edition.established === true && /Dar Ihya/.test(maq.edition.publisher) && /Mur'ib/.test(maq.edition.editors) && /1422 AH/.test(maq.edition.printing) && /PDF page 3/.test(maq.edition.basis));
ok("the Mufradat edition is NOT claimed: no title page or imprint was found and no publisher or editor is guessed", muf.edition.established === false && /not shown/.test(muf.edition.publisher) && /not shown/.test(muf.edition.editors));
ok("both scans are recorded with an exact path, SHA-256, page count and offset, and as outside the repository", rec.sources.every(s => /^[0-9a-f]{64}$/.test(s.file.sha256) && s.file.pages > 900 && s.file.path && s.inside_repository === false && s.registered_in_data_sources_json === false) && /printed page \+ 33/.test(maq.page_offset) && /PDF page = printed page \(/.test(muf.page_offset));
{
  // no scan has been copied into the repository
  const found = [];
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { if (["node_modules", ".git"].includes(e.name)) continue; const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.pdf$/i.test(e.name)) found.push(path.relative(ROOT, f)); } };
  walk(ROOT);
  ok("no PDF (scan) is stored in the repository", found.length === 0, found.join());
}
ok("data/sources.json still does not register either book and the licensing record is untouched", !/Maqayees|Mufradat|مفردات|مقاييس/.test(txt("data/sources.json")) && /changed no licensing record/.test(rec.policy_note));

/* ---- the ledger ---- */
const ledger = rec.verification_ledger;
ok("every ledger entry names source, printed page, PDF page, entry, paraphrase, bearing, extent and uncertainty", ledger.length >= 30 && ledger.every(l => l.id && l.source_id && Number.isInteger(l.printed_page) && Number.isInteger(l.pdf_page) && l.entry_inspected && l.paraphrase && l.bears_on.length && l.entry_fully_checked && l.remaining_uncertainty && l.read_at));
ok("PDF pages follow the offsets (Maqayis +33, Mufradat +0) for every entry", ledger.every(l => l.pdf_page === l.printed_page + (l.source_id === "SRC-CLASSICAL-MAQAYIS" ? 33 : 0)));
ok("every review id a ledger entry bears on exists in the cross-check", ledger.every(l => l.bears_on.every(b => b.review_id ? byId.has(b.review_id) : /^HS-\d+$/.test(b.claim_ref))));
ok("the six reported findings and the angel-word passage each have a ledger entry at the right page", [["RC-001", 569], ["RC-002", 491], ["RC-003", 407], ["RC-004", 483], ["RC-005", 137], ["RC-007", 689], ["RC-010", 92], ["RC-012", 899], ["RC-023", 776]].every(([id, pg]) => ledger.find(l => l.id === id).printed_page === pg));
ok("continuation pages listed in the Batch 2 plan were read (Mufradat 690, 731, 754, 775, 776, 785, 786; Maqayis 84, 909, 988)", [[690, "M"], [731, "M"], [754, "M"], [775, "M"], [776, "M"], [785, "M"], [786, "M"]].every(([pg]) => ledger.some(l => l.source_id === "SRC-CLASSICAL-MUFRADAT" && l.printed_page === pg)) && [84, 909, 988].every(pg => ledger.some(l => l.source_id === "SRC-CLASSICAL-MAQAYIS" && l.printed_page === pg)));
ok("absence is never asserted beyond named pages (each absence entry says so)", ledger.filter(l => /no entry|not where|No entry/i.test(l.paraphrase)).every(l => /only|not established|page|Absence|absence/.test(l.remaining_uncertainty + " " + l.entry_fully_checked)));

/* ---- correction by addendum, not by edit ---- */
const head = (() => { try { return JSON.parse(cp.execSync("git show HEAD:data/qurra/review/classical-crosscheck.json", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 })); } catch (e) { return null; } })();
if (head) {
  const strip = f => { const o = { ...f }; delete o.addenda; delete o.applies_to; return o; };
  ok("every finding is unchanged against the committed cross-check except for the optional addenda and applies_to fields", head.findings.length === cross.findings.length && head.findings.every((f, i) => JSON.stringify(strip(f)) === JSON.stringify(strip(cross.findings[i]))));
  ok("the committed findings' schema and phase are unchanged", head.schema === cross.schema && head.phase === cross.phase && head.method_note === cross.method_note);
} else console.log("(git history unavailable: the committed-comparison checks were skipped)");
ok("the addenda in the cross-check equal the reconciliation record and carry the verbatim original claim", JSON.stringify(cross.addenda) === JSON.stringify(rec.cross_check_addenda) && cross.addenda.every(a => a.target_review_ids.every(id => byId.get(id)[a.original_claim.field] === a.original_claim.text)));
ok("addenda are sequenced and dated, and each states supported, interpretation and unknown separately", cross.addenda.every((a, i) => a.sequence === i + 1 && a.recorded_on === "2026-10-10" && a.what_the_source_explicitly_supports.length && a.interpretation.length && a.still_unknown.length && a.effect_on_original));
ok("cc1-138 is superseded by an addendum, not edited: the original type and text remain and the restated type is AGREES", byId.get("cc1-138").finding_type === "SOURCE_DOES_NOT_ADDRESS_IT" && byId.get("cc1-138").source_evidence === "Gloss 'path, way' is not discussed in the entry read." && cross.addenda.find(a => a.addendum_id === "cc1-add-001").restated_finding_type === "AGREES");
ok("cc1-137 keeps its type and its 'not located' sentence; the addendum records the located entries", byId.get("cc1-137").finding_type === "POSSIBLE_CORRECTION" && /was not located in this pass/.test(byId.get("cc1-137").source_evidence) && /Maqayis p\. 491/.test(cross.addenda.find(a => a.addendum_id === "cc1-add-002").what_the_source_explicitly_supports[0]));
ok("applies_to was not changed: only cc1-032 has a scope and it is still malak-1", cross.findings.filter(f => f.applies_to !== undefined).map(f => f.review_id).join() === "cc1-032" && JSON.stringify(byId.get("cc1-032").applies_to) === JSON.stringify(["malak-1"]));
ok("no finding's status was changed to anything but the original", cross.findings.every(f => f.status === "needs_editorial_decision"));
ok("the Iblis addendum records the attribution in both books and does not restate the type", /they said/.test(cross.addenda.find(a => a.addendum_id === "cc1-add-003").what_the_source_explicitly_supports[0]) && cross.addenda.find(a => a.addendum_id === "cc1-add-003").restated_finding_type === null);
ok("the angel-word addendum targets all four findings that share the assessment and says Mufradat records both derivations", JSON.stringify(cross.addenda.find(a => a.addendum_id === "cc1-add-008").target_review_ids) === JSON.stringify(["cc1-030", "cc1-031", "cc1-032", "cc1-033"]) && /both derivations/.test(cross.addenda.find(a => a.addendum_id === "cc1-add-008").interpretation[0]));
ok("the lightened-anna addendum limits its use (not evidence for a token)", /not cite this finding as evidence for a specific token/i.test(cross.addenda.find(a => a.addendum_id === "cc1-add-005").effect_on_original));

/* ---- frozen history ---- */
ok("the frozen Batch 1 manifest is intact", cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/history-manifest.js"), "--check"], { encoding: "utf8" }).status === 0);
ok("every historical statement is quoted verbatim from its unedited file and marked not edited", rec.historical_statements.length >= 9 && rec.historical_statements.every(h => txt(h.file).includes(h.quote) && h.frozen_file_edited === false && ["superseded_in_part", "supported", "contradicted", "qualified", "resolved"].includes(h.status_now)));
ok("errata E-06 and E-07 still say what they said (the history is not erased)", /No classical index under .* is established/.test(txt("data/qurra/review/lexical-review-batch1-errata.json")) && /not with the 'it is said' hedge Mufradat uses/.test(txt("data/qurra/review/lexical-review-batch1-errata.json")));
ok("errata addenda are sequenced and cover E-06, E-07 and the audit's Mufradat inference", rec.errata_addenda.every((e, i) => e.sequence === i + 1) && ["E-06", "E-07", "Audit F-11"].every(k => rec.errata_addenda.some(e => e.addends === k)));

/* ---- no overclaim, no decisions ---- */
{
  const allowed = s => s.replace(/not independently verified/g, "").replace(/`verified`/g, "").replace(/expert_reviewed or verified/g, "").replace(/reviewed or verified/g, "").replace(/Verified source locations/g, "").replace(/unverified/g, "");
  ok("the document never claims a source was verified beyond what was read (only the ledger heading and the reserved status use the word)", !/\bverified\b/i.test(allowed(md)), (allowed(md).match(/.{40}\bverified\b.{20}/i) || [""])[0]);
}
ok("the decisions not made are stated: no root assigned, nothing marked reviewed, no token reading, quadriliterals untouched", rec.scholarly_decisions_not_made.length === 4 && /No root was assigned/.test(rec.scholarly_decisions_not_made[0]) && /expert_reviewed or verified/.test(rec.scholarly_decisions_not_made[1]) && /Quadriliteral/.test(rec.scholarly_decisions_not_made[3]));
ok("the record names no root_id and no reduced quadriliteral root", !JSON.stringify(rec).includes("root_id") && !md.includes("ز ل ل"));
ok("the reconciliation says the scans were read by Claude and the unresolved questions remain", /not a scholar/.test(rec.note) && rec.unresolved_questions.length >= 5 && /Mufradat scan/.test(rec.unresolved_questions.join(" ")));

/* ---- current documents carry the updates ---- */
ok("the phase-1 cross-check document gained a dated addendum and kept its original text", /## Addendum: reconciliation 1 \(2026-10-10\)/.test(txt("docs/classical-source-crosscheck-phase1.md")) && /148 findings/.test(txt("docs/classical-source-crosscheck-phase1.md")));
ok("the root-indexing proposal no longer infers that Mufradat files كان and ماء by root", !/Mufradat's recorded page order suggests/.test(txt("docs/root-indexing-convention-proposal.md")) && /HS-08/.test(txt("docs/root-indexing-convention-proposal.md")));
{
  const plan = rd("data/qurra/review/lexical-review-batch2-plan.json");
  ok("the Batch 2 plan records the angel-word finding, the withdrawn locator note and the new checks", plan.scan_findings.some(s => s.id === "S-09" && s.requires_followup) && plan.scan_checks.some(s => s.id === "SC-S776" && s.statement === "differs") && /withdrawn/.test(plan.scan_findings.find(s => s.id === "S-08").title));
  ok("the Batch 2 plan's malak-1 item reflects both Mufradat passages", /p\. 776/.test(plan.items.find(i => i.item_id === "lrq-lemma-malak-1").evidence_establishes.join(" ")));
}
const gen = fs.readFileSync(path.join(ROOT, "scripts/report/classical-source-reconciliation.js"), "utf8");
ok("the generator writes only its Markdown output", (gen.match(/writeFileSync\(/g) || []).length === 1);
ok("the reconciliation document is up to date (--check)", cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/classical-source-reconciliation.js"), "--check"], { encoding: "utf8" }).status === 0);

console.log("test-classical-reconciliation: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
