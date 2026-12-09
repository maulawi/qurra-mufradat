#!/usr/bin/env node
"use strict";
/* Lexical review batch 1: the report covers exactly the first 30 queue items, cites only real review ids, quotes the
   recorded evidence verbatim, keeps source indexing apart from roots, and changes nothing in production data. */
const fs = require("fs"), path = require("path"), cp = require("child_process");
const ROOT = path.resolve(__dirname, "..", "..");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };

const queue = rd("data/qurra/review/history/batch1/lexical-review-queue.json");   // the frozen queue batch 1 was chosen from
const cross = rd("data/qurra/review/classical-crosscheck.json");
const cues = rd("data/qurra/review/lexical-review-batch1-homograph-cues.json");
const rev = rd("data/qurra/review/lexical-review-batch1.json");
const md = fs.readFileSync(path.join(ROOT, "docs/lexical-review-batch1.md"), "utf8");
const first30 = queue.items.slice(0, 30);
const judged = rank => rev.items.find(r => r.rank === rank);

/* ---- scope: the exact first 30, in queue order ---- */
ok("exactly 30 judgements, ranks 1..30", rev.items.length === 30 && rev.items.map(i => i.rank).sort((a, b) => a - b).join() === Array.from({ length: 30 }, (_, i) => i + 1).join());
ok("each of the 30 queue ids has exactly one item section", first30.every(q => md.split("(`" + q.id + "`)").length === 2));
ok("the summary table lists ranks 1..30 in the queue's order", (() => { const rows = [...md.matchAll(/^\| (\d+) \| [^|]+ \| [ABC] \|/gm)].map(m => Number(m[1])); return rows.join() === Array.from({ length: 30 }, (_, i) => i + 1).join(); })());
ok("queue items outside the first 30 are not presented as reviewed", queue.items.slice(30, 60).every(q => !md.includes("(`" + q.id + "`)")));
ok("tracks follow the queue kind (open root A, homograph B, classical flag C)", first30.every(q => judged(q.rank).track === { lemma_root_open: "A", context_dependent_spelling: "B", lemma_classical_flag: "C" }[q.kind]));
const allowed = t => (t === "B" ? rev.decisions_allowed.context_items : rev.decisions_allowed.root_items);
ok("every decision is one of the allowed values for its track", rev.items.every(r => allowed(r.track).includes(r.decision)));
ok("every item has inference, a step, unresolved and blocking lists, and needs", rev.items.every(r => r.inference.length && r.proposal && Array.isArray(r.unresolved) && Array.isArray(r.blocking) && r.needs));

/* ---- evidence discipline ---- */
const cited = [...new Set(md.match(/cc1-\d{3}/g) || [])];
ok("every cited review id exists in the cross-check", cited.length > 25 && cited.every(id => cross.findings.some(f => f.review_id === id)));
const quoted = [...new Set([...md.matchAll(/- `(cc1-\d{3})`/g)].map(m => m[1]))];
ok("recorded evidence is quoted verbatim for every finding shown", quoted.length > 25 && quoted.every(id => md.includes(cross.findings.find(f => f.review_id === id).source_evidence)));
ok("evidence, interpretation, inference and recommendation are labelled separately", ["**Source evidence**", "**Previous reviewer's interpretation:**", "**Editorial inference**", "**Recommended step:**", "**Current QURRA data:**"].every(l => md.includes(l)));
ok("the verification limit is stated", /scans are not in this environment/.test(md) && /not re-checked against the scans/.test(md));
ok("nothing is claimed as expert_reviewed or verified", !/expert_reviewed/.test(md.replace(/`expert_reviewed`/g, "")) && !/\bverified\b/i.test(md.replace(/`verified`/g, "")));
ok("no recommendation is presented as applied", (md.match(/\(Not applied\.\)/g) || []).length === 30);

/* ---- methodology ---- */
ok("source indexing is kept apart from roots", /Source indexing is evidence, never an automatic QURRA root/.test(md) && /Index heading versus radical origin/.test(md));
ok("no root with the letters of the reduced form of the quadriliteral candidates is mentioned", !md.includes("ز ل ل"));
ok("no proposal reduces or collapses a root", !/reduce|collapse/i.test(rev.items.map(r => r.proposal).join(" ")));
ok("specific decisions (nas, nisa, aya, mulk, sirat)", judged(1).decision === "propose_candidate_for_review" && judged(3).decision === "keep_unresolved" && judged(4).decision === "keep_unresolved" && judged(23).decision === "retain_current" && judged(24).decision === "needs_additional_source_review");
ok("mulk-1: the report says the flag comes from a finding about the angel word", /concerns the angel word/.test(md));
ok("ahad-1: the index heading is stored apart from the radical origin", md.includes("stored as the classical index heading rather than as a rival root"));

/* ---- Track B data ---- */
const homographs = first30.filter(q => q.kind === "context_dependent_spelling");
ok("cues exist for the 11 homograph items and their counts equal the queue's token counts", cues.spellings.length === 11 && homographs.every(q => { const c = cues.spellings.find(s => s.id === q.id); return c && c.tokens === q.tokens && Object.values(c.cue_counts).reduce((a, b) => a + b, 0) === q.tokens && c.token_list.length === q.tokens; }));
ok("the cues assign no reading", cues.spellings.every(s => s.token_list.every(t => !("lemma" in t) && !("reading" in t) && !("lemma_id" in t))));
const dara = cues.spellings.flatMap(s => s.token_list.filter(t => t.cue === "followed_by_dara_verb").map(t => t.token)).sort();
ok("the dara-verb group is exactly the four tokens read against the verse text", dara.join() === ["31:34:12", "31:34:18", "45:32:12", "46:9:7"].sort().join());
ok("ala: fifteen imperfect-verb tokens are listed for verse reading", cues.spellings.find(s => s.rank === 30).cue_counts.followed_by_imperfect_verb === 15);
ok("alla: three damma tokens and one noun token are the ones to read", (() => { const s = cues.spellings.find(x => x.rank === 28); return s.cue_counts.verb_surface_ends_in_damma === 3 && s.cue_counts.followed_by_non_verb === 1; })());
ok("the ma family totals 1,707 tokens", cues.spellings.filter(s => [5, 6, 16, 17, 19, 22].includes(s.rank)).reduce((n, s) => n + s.tokens, 0) === 1707);

/* ---- nothing in production changes ---- */
for (const f of ["scripts/report/lexical-review-batch1.js", "scripts/report/homograph-cues.js"]) {
  const s = fs.readFileSync(path.join(ROOT, f), "utf8");
  ok(f + " writes only its own output (one writeFileSync)", (s.match(/writeFileSync\(/g) || []).length === 1);
}
const run = f => cp.spawnSync(process.execPath, ["--max-old-space-size=8192", path.join(ROOT, f), "--check"], { encoding: "utf8" });
const man = run("scripts/report/history-manifest.js");
ok("the batch 1 report, JSON and cues are frozen and unchanged (history manifest)", man.status === 0, (man.stderr || "").slice(0, 200));
const b = run("scripts/report/homograph-cues.js");
ok("the cues still recompute from the frozen queue and the current tokens (--check)", b.status === 0, b.stderr.slice(0, 200));

console.log("test-review-batch1: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
