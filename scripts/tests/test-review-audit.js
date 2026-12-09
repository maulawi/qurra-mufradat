#!/usr/bin/env node
"use strict";
/* Audit of lexical review batch 1: the audit is complete, reproducible, and changes nothing it audits.
   It also pins the confirmed findings (mulk-1 attribution, ins-1 candidate, cue gaps) so a regression is noticed. */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..", "..");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };

const audit = rd("data/qurra/review/lexical-review-batch1-audit.json");
const input = rd("data/qurra/review/lexical-review-batch1-audit-input.json");
const md = fs.readFileSync(path.join(ROOT, "docs/lexical-review-batch1-audit.md"), "utf8");
const proposal = fs.readFileSync(path.join(ROOT, "docs/root-indexing-convention-proposal.md"), "utf8");
const queue = rd("data/qurra/review/history/batch1/lexical-review-queue.json");   // the frozen queue the audit was run against

/* ---- completeness ---- */
ok("all 30 items carry an audit classification from the allowed set", audit.traceability.per_item.length === 30 && audit.traceability.per_item.every(p => input.classes.includes(p.classification)));
ok("audit ids and ranks equal the queue's first 30", audit.traceability.per_item.every((p, i) => p.rank === i + 1 && p.id === queue.items[i].id && p.form === queue.items[i].form));
ok("every automatic traceability check passes", audit.traceability.automatic_checks.length >= 8 && audit.traceability.automatic_checks.every(c => c.pass), JSON.stringify(audit.traceability.automatic_checks.filter(c => !c.pass)));
ok("counts add up", Object.values(audit.counts.items_by_classification).reduce((a, b) => a + b, 0) === 30 && Object.values(audit.counts.findings_by_classification).reduce((a, b) => a + b, 0) === audit.findings.length);
ok("every finding has classification, severity, affected evidence, a correction and a scholarly flag, and none is applied", audit.findings.every(f => input.classes.includes(f.classification) && ["low", "medium", "high"].includes(f.severity) && f.evidence && f.recommended_correction && typeof f.scholarly_review_required === "boolean" && f.correction_applied === false));
ok("finding ids are unique", new Set(audit.findings.map(f => f.id)).size === audit.findings.length);

/* ---- the three confirmed investigations ---- */
const m = audit.mulk_investigation;
ok("mulk-1: the flag comes only from the multi-lemma finding cc1-032, shared with three other lemmas", m.flagged_multi_lemma_findings_in_cross_check.length === 1 && m.flagged_multi_lemma_findings_in_cross_check[0].review_id === "cc1-032" && m.flagged_multi_lemma_findings_in_cross_check[0].lemmas_listed.length === 4);
ok("mulk-1: affected queue items are mulk-1, malik-1 and malik-2 only", m.items_whose_flag_would_not_apply_under_the_proposal.sort().join() === ["lrq-lemma-malik-1", "lrq-lemma-malik-2", "lrq-lemma-mulk-1"].join());
ok("mulk-1: the dry run drops it from the first 30 and admits one other item", m.dry_run_with_proposed_rule.leaves_first_30.join() === "lrq-lemma-mulk-1" && m.dry_run_with_proposed_rule.enters_first_30.length === 1);
ok("mulk-1: the production root is untouched (provisional م ل ك) and the audit states no production record is affected", m.lemma.root_status === "provisional" && m.lemma.root_id === "root-m-l-k" && m.production_records_affected === "none");

const ins = audit.ins_investigation;
ok("ins-1: the second candidate is a duplicate of the first once hamza carriers are normalised", ins.duplicate_after_canonicalising === true && ins.noncanonical_letters_in_candidates.join() === "أ");
ok("ins-1: the audit records the state it found (two candidates, the second non-canonical) and proposes, not applies", ins.candidates_in_generated_lemma.length === 2 && JSON.stringify(ins.lexicon_entry.root_alt) === JSON.stringify(["أ ن س"]) && /Not applied/.test(ins.smallest_safe_correction));
ok("ins-1: the audit did not substitute an unsupported candidate", !/replace.*ن س ي/.test(ins.smallest_safe_correction));
{
  // the later cleanup applied exactly the audit's smallest correction (see the errata); the live entry no longer carries the duplicate
  const live = JSON.parse(fs.readFileSync(path.join(ROOT, "data/lexicon/07-nouns-c.json"), "utf8")).entries.find(e => e.lemma_id === "ins-1");
  ok("ins-1 (live): the duplicate root_alt is gone and the rest of the entry is intact", live.root_alt === undefined && live.root === "ء ن س" && live.rs === "disputed" && live.lemma_id === "ins-1");
}

const c = audit.cue_audit;
ok("cues: every token of the eleven spellings re-verified with no mismatch", c.spellings.length === 11 && c.total_mismatches === 0 && c.spellings.every(s => s.listed_all && s.occurrences_accounted_for));
ok("cues: the dara cue has 4 tokens and misses 16 of the related interrogative idiom", c.dara_cue_tokens.length === 4 && c.dara_missed_tokens.length === 16 && c.dara_missed_tokens.every(t => t.next_lemma === "adraa-1"));
ok("cues: three of the four ma examples are corroborated by the project's English, 45:32 is not", c.four_ma_examples.filter(e => e.corroborated_by_project_english).length === 3 && !c.four_ma_examples.find(e => e.token === "45:32:12").corroborated_by_project_english);
ok("cues: the water lemma and the particle share no spelling", c.ma_water_overlap.shared.length === 0);
ok("cues: all fifteen ala imperfect-verb tokens are listed with the project's English", c.ala_imperfect_group.length === 15 && c.ala_imperfect_group.every(t => t.pickthall.length > 5));
ok("cues: the illa readings record the examples that do not fit", ["2:237:12", "4:22:3", "3:112:5", "11:88:26", "7:188:19"].every(t => c.illa_cue.tokens_in_readings_not_fitting_the_frame.includes(t)));

/* ---- source verification is never claimed ---- */
const sv = audit.source_verification;
ok("every cited location is listed and none is marked verified", sv.locations_cited_in_batch_report.length > 20 && sv.locations_cited_in_batch_report.every(r => /^unverified/.test(r.status)));
ok("the Maqayis page-order test is recorded with all its inversions, including the reported pair", sv.suspected_maqayis_page_order.maqayis.inversions.some(x => /أله \(p\. 69\).*ألك \(p\. 71\)/.test(x)) && sv.suspected_maqayis_page_order.maqayis.inversions.length > 5);
ok("findings without a recorded location are listed", sv.findings_without_a_recorded_location.includes("cc1-013"));
ok("the audit says the scans were unavailable and nothing was verified", /scans? .*unavailable|unavailable/i.test(md) && /no page reference or quotation was verified/.test(md));

/* ---- the convention proposal adopts nothing ---- */
ok("the proposal covers the four notions and the three names", ["Dictionary source indexing", "Historical or etymological radical origin", "Synchronic QURRA root", "Proper-name handling"].every(s => proposal.includes(s)) && ["آدم", "إبليس", "الله"].every(s => proposal.includes(s)));
ok("the proposal adopts no convention, marks scholarly approval, and keeps four-radical roots", /adopts no convention/.test(proposal) && /scholarly approval/i.test(proposal) && /does not reduce any four-radical root/.test(proposal) && !proposal.includes("ز ل ل root is"));

/* ---- nothing audited is changed ---- */
const src = fs.readFileSync(path.join(ROOT, "scripts/report/lexical-review-batch1-audit.js"), "utf8");
ok("the generator writes only its two outputs", (src.match(/writeFileSync\(/g) || []).length === 2);
const man = cp.spawnSync(process.execPath, ["--max-old-space-size=8192", path.join(ROOT, "scripts/report/history-manifest.js"), "--check"], { encoding: "utf8" });
ok("the audit and its input are frozen and unchanged (history manifest)", man.status === 0, (man.stderr || "").slice(0, 200));

console.log("test-review-audit: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
