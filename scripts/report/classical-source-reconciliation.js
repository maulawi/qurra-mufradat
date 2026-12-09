#!/usr/bin/env node
"use strict";
/* Renders docs/classical-source-reconciliation.md from data/qurra/review/classical-source-reconciliation.json (READ-ONLY)
   and checks the record against the cross-check and the frozen Batch 1 files.

   Checks: every ledger entry is well formed and its page offset is consistent; every review id it bears on exists; the
   addenda written into the cross-check equal the addenda in the reconciliation record; every addendum quotes the
   original claim verbatim from the finding it targets; every historical statement is quoted verbatim from its file; the
   frozen Batch 1 manifest is intact; no frozen file was edited.

   Usage: node scripts/report/classical-source-reconciliation.js [--check] */
const fs = require("fs");
const path = require("path");
const cp = require("child_process");

const ROOT = path.resolve(__dirname, "..", "..");
const OUT = path.join(ROOT, "docs", "classical-source-reconciliation.md");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const txt = p => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
const rec = rd("data/qurra/review/classical-source-reconciliation.json");
const cross = rd("data/qurra/review/classical-crosscheck.json");
const byId = new Map(cross.findings.map(f => [f.review_id, f]));
const RELATIONS = new Set(["confirms", "qualifies", "contradicts", "new_evidence", "no_bearing"]);
const OUTCOMES = new Set(["confirmed", "confirmed_with_limit", "qualified", "contradicted", "superseded_in_part", "resolved_suspicion"]);
const ADDENDUM_TYPES = new Set(["correction", "qualification", "supersession_in_part", "confirmation_limit"]);
const problems = [];
const bad = m => problems.push(m);

/* the frozen Batch 1 history must be intact */
const man = cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/history-manifest.js"), "--check"], { encoding: "utf8" });
if (man.status !== 0) bad("the frozen Batch 1 manifest check failed: " + man.stderr.trim());

/* ledger */
const ledger = new Map(rec.verification_ledger.map(l => [l.id, l]));
if (ledger.size !== rec.verification_ledger.length) bad("duplicate ledger ids");
const srcBy = new Map(rec.sources.map(s => [s.source_id, s]));
rec.verification_ledger.forEach(l => {
  const need = ["id", "source_id", "printed_page", "pdf_page", "entry_inspected", "read_at", "paraphrase", "bears_on", "entry_fully_checked", "remaining_uncertainty"];
  need.forEach(k => { if (l[k] === undefined || l[k] === "" || (Array.isArray(l[k]) && !l[k].length)) bad(`${l.id}: missing ${k}`); });
  if (!srcBy.has(l.source_id)) bad(`${l.id}: unknown source`);
  const off = l.source_id === "SRC-CLASSICAL-MAQAYIS" ? 33 : 0;
  if (l.pdf_page !== l.printed_page + off) bad(`${l.id}: pdf page ${l.pdf_page} is not printed ${l.printed_page} + ${off}`);
  (l.bears_on || []).forEach(b => {
    if (!RELATIONS.has(b.relation)) bad(`${l.id}: relation ${b.relation}`);
    if (b.review_id && !byId.has(b.review_id)) bad(`${l.id}: unknown review id ${b.review_id}`);
    if (!b.review_id && !(b.claim_ref && /^HS-\d+$/.test(b.claim_ref))) bad(`${l.id}: bears_on needs a review_id or a claim_ref`);
  });
});

/* addenda: equal to what the cross-check carries, quoting the original verbatim */
const inFile = cross.addenda || [];
if (JSON.stringify(inFile) !== JSON.stringify(rec.cross_check_addenda)) bad("the addenda in classical-crosscheck.json differ from cross_check_addenda in the reconciliation record");
rec.cross_check_addenda.forEach((a, i) => {
  if (!ADDENDUM_TYPES.has(a.type)) bad(`${a.addendum_id}: type ${a.type}`);
  if (a.sequence !== i + 1) bad(`${a.addendum_id}: sequence is not ${i + 1}`);
  a.verification.forEach(v => { if (!ledger.has(v)) bad(`${a.addendum_id}: unknown ledger id ${v}`); });
  a.target_review_ids.forEach(id => {
    const f = byId.get(id);
    if (!f) { bad(`${a.addendum_id}: unknown finding ${id}`); return; }
    if (f[a.original_claim.field] !== a.original_claim.text) bad(`${a.addendum_id}: the original claim is not verbatim in ${id}.${a.original_claim.field}`);
    if (!(f.addenda || []).includes(a.addendum_id)) bad(`${id} does not list ${a.addendum_id}`);
  });
});
cross.findings.filter(f => f.addenda).forEach(f => f.addenda.forEach(id => { if (!rec.cross_check_addenda.some(a => a.addendum_id === id && a.target_review_ids.includes(f.review_id))) bad(`${f.review_id} lists unknown addendum ${id}`); }));

/* reconciliation findings */
rec.findings.forEach(r => {
  if (!OUTCOMES.has(r.outcome)) bad(`${r.id}: outcome ${r.outcome}`);
  r.review_ids.forEach(id => { if (!byId.has(id)) bad(`${r.id}: unknown review id ${id}`); });
  r.ledger.forEach(id => { if (!ledger.has(id)) bad(`${r.id}: unknown ledger id ${id}`); });
  if (r.addendum && !rec.cross_check_addenda.some(a => a.addendum_id === r.addendum)) bad(`${r.id}: unknown addendum ${r.addendum}`);
  if (!r.original_claim.startsWith("(")) {
    const hay = r.review_ids.flatMap(id => ["source_evidence", "assessment", "recommendation", "source_location"].map(k => byId.get(id)[k] || "")).concat(rec.historical_statements.map(h => txt(h.file)));
    if (!hay.some(h => h.includes(r.original_claim))) bad(`${r.id}: the original claim is not verbatim in the cross-check or a historical file`);
  }
});

/* historical statements: verbatim in their files, files unedited */
rec.historical_statements.forEach(h => { if (!txt(h.file).includes(h.quote)) bad(`${h.id}: the quotation is not verbatim in ${h.file}`); if (h.frozen_file_edited !== false) bad(`${h.id}: frozen_file_edited must be false`); });

if (problems.length) { console.error(problems.join("\n")); process.exit(1); }

/* ---------- Markdown ---------- */
const esc = s => String(s).replace(/\|/g, "\\|");
const M = [];
const P = (...a) => M.push(...a);
const src = id => id === "SRC-CLASSICAL-MAQAYIS" ? "Maqayis" : "Mufradat";
P("# Classical source reconciliation 1", "",
  "Generated by `scripts/report/classical-source-reconciliation.js` from `data/qurra/review/classical-source-reconciliation.json`. Do not edit by hand.", "",
  `Recorded ${rec.recorded_on} (${rec.sequence_label}).`, "",
  rec.note, "",
  "## The scans: location and edition", "",
  ...rec.sources.flatMap(s => [`### ${src(s.source_id)}: ${s.title_ar}`, "",
    `- **Author:** ${s.author}.`, `- **File:** \`${s.file.path}\`, ${s.file.pages} pages, SHA-256 \`${s.file.sha256}\`. Text layer: ${s.file.text_layer}.`,
    `- **Edition established:** ${s.edition.established ? "yes" : "no"}. Basis: ${s.edition.basis}.`,
    ...(s.edition.established ? [`- **Edition:** ${s.edition.description}; ${s.edition.publisher}; edited by ${s.edition.editors}; ${s.edition.printing}.`] : [`- **Edition details:** ${s.edition.description} Publisher: ${s.edition.publisher}. Editors: ${s.edition.editors}.`]),
    `- **Note:** ${s.edition.note}`, `- **Page offset:** ${s.page_offset}.`, `- **In the repository:** ${s.inside_repository ? "yes" : "no"}. **Registered in data/sources.json:** ${s.registered_in_data_sources_json ? "yes" : "no"}.`, ""]),
  rec.policy_note, "", "Method: " + rec.method, "",
  "## Finding-by-finding reconciliation", "",
  "| Id | Cross-check ids | Outcome | Addendum | Ledger |", "|---|---|---|---|---|",
  ...rec.findings.map(r => `| ${r.id} | ${r.review_ids.join(", ")} | ${r.outcome} | ${r.addendum || "none"} | ${r.ledger.join(", ") || "none"} |`), "",
  "### Detail", "");
rec.findings.forEach(r => {
  P(`#### ${r.id}: ${r.review_ids.join(", ")} (${r.outcome})`, "",
    `- **Original claim (as recorded):** ${r.original_claim}`, "- **What the source explicitly supports:**", ...r.explicitly_supported.map(x => "  - " + x),
    "- **Interpretation:**", ...r.interpretation.map(x => "  - " + x), "- **Still unknown:**", ...r.unknown.map(x => "  - " + x),
    `- **Decision on the record:** ${r.decision_on_record}`, `- **Next action:** ${r.next_action || "none"}`, "");
});
P("## Verified source locations (the ledger)", "",
  "Every passage read in this reconciliation. 'Read at' says whether a high-zoom crop of the lines was read as well as the page.", "",
  "| Id | Source | Printed | PDF | Entry inspected | Bears on | Entry fully checked | Remaining uncertainty |", "|---|---|---|---|---|---|---|---|",
  ...rec.verification_ledger.map(l => `| ${l.id} | ${src(l.source_id)} | ${l.printed_page} | ${l.pdf_page} | ${esc(l.entry_inspected)} | ${esc(l.bears_on.map(b => `${b.review_id || b.claim_ref} ${b.relation}`).join("; "))} | ${esc(l.entry_fully_checked)} | ${esc(l.remaining_uncertainty)} |`), "",
  "### Paraphrases", "", ...rec.verification_ledger.map(l => `- **${l.id}** (${src(l.source_id)} p. ${l.printed_page}, ${l.read_at}): ${l.paraphrase}`), "",
  "## Addenda written into the cross-check", "",
  "Mechanism: an optional top-level `addenda` array, and an optional `addenda` list of ids on each targeted finding. No finding text, type, scope (`applies_to`) or status was changed; a consumer that ignores `addenda` sees the original findings exactly.", "",
  "| Addendum | Targets | Type | Restated type | Verification | Effect on the original |", "|---|---|---|---|---|---|",
  ...rec.cross_check_addenda.map(a => `| ${a.addendum_id} | ${a.target_review_ids.join(", ")} | ${a.type} | ${a.restated_finding_type || "none"} | ${a.verification.join(", ")} | ${esc(a.effect_on_original)} |`), "",
  "## Historical statements this evidence supersedes, qualifies or resolves", "",
  "The frozen records are not edited. Each statement is quoted verbatim from its file.", "",
  "| Id | File | Where | Quoted statement | Status now | Evidence |", "|---|---|---|---|---|---|",
  ...rec.historical_statements.map(h => `| ${h.id} | \`${h.file}\` | ${esc(h.locator)} | ${esc(h.quote)} | ${h.status_now} | ${h.by.join(", ")} |`), "",
  ...rec.historical_statements.map(h => `- **${h.id}.** ${h.note}`), "",
  "### Errata addenda (sequenced, recorded here)", "", ...rec.errata_addenda.map(e => `${e.sequence}. **${e.id}** (adds to ${e.addends}): ${e.text}`), "",
  "## Current documents updated", "", ...rec.current_documents_updated.map(d => `- \`${d.file}\`: ${d.change}`), "",
  "## Unresolved questions", "", ...rec.unresolved_questions.map(x => "- " + x), "",
  "## Recommended next actions", "", ...rec.next_actions.map(x => "- " + x), "",
  "## Decisions not made", "", ...rec.scholarly_decisions_not_made.map(x => "- " + x), "");
const text = M.join("\n");
if (require.main === module) {
  if (process.argv.includes("--check")) {
    if (!fs.existsSync(OUT) || fs.readFileSync(OUT, "utf8").replace(/\r\n/g, "\n") !== text) { console.error("STALE docs/classical-source-reconciliation.md — run: node scripts/report/classical-source-reconciliation.js"); process.exitCode = 1; }
    else console.log("classical source reconciliation: up to date");
  } else { fs.writeFileSync(OUT, text); console.log("wrote docs/classical-source-reconciliation.md (" + text.length + " chars)"); }
}
module.exports = { text };
