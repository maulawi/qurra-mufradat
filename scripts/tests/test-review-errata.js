#!/usr/bin/env node
"use strict";
/* Errata for lexical review batch 1: every erratum quotes the original verbatim from a frozen record, the frozen
   records are unchanged apart from their pointer to the errata, and the errata state the corrections they apply. */
const fs = require("fs"), path = require("path"), cp = require("child_process"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..", "..");
const rd = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const txt = p => fs.readFileSync(path.join(ROOT, p), "utf8").replace(/\r\n/g, "\n");
let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };

const er = rd("data/qurra/review/lexical-review-batch1-errata.json");
const manifest = rd("data/qurra/review/history/batch1/MANIFEST.json");
const md = txt("docs/lexical-review-batch1-errata.md");
const sha = s => crypto.createHash("sha256").update(s).digest("hex");

/* ---- the errata are well formed and quote the originals verbatim ---- */
ok("erratum ids are unique and every erratum is complete", new Set(er.errata.map(e => e.id)).size === er.errata.length && er.errata.every(e => e.id && e.audit_finding && e.where && e.original && e.problem && e.corrected && e.effect_on_recommendation && typeof e.requested === "boolean"));
ok("the corrected statement differs from the original in every erratum", er.errata.every(e => e.corrected !== e.original));
const frozen = er.historical_records.files.filter(f => !/\.md$/.test(f) || true);
const corpus = f => (fs.existsSync(path.join(ROOT, f)) ? txt(f) : "");
const allFrozen = er.historical_records.files.map(corpus).join("\n");
ok("every original is a verbatim substring of a frozen historical record", er.errata.every(e => allFrozen.includes(e.original)), er.errata.filter(e => !allFrozen.includes(e.original)).map(e => e.id).join());
ok("each erratum names a frozen file in its location", er.errata.every(e => er.historical_records.files.some(f => e.where.includes(f.split("/").pop()) || e.where.includes(f))));
ok("the corrections asked for (F-05 to F-10) are present and marked requested", ["F-05", "F-06", "F-07", "F-08", "F-09", "F-10"].every(f => er.errata.some(e => e.audit_finding === f && e.requested)));
ok("additional errata are marked as not requested", er.errata.filter(e => !e.requested).length >= 1 && er.errata.filter(e => !e.requested).every(e => !/^F-(05|06|07|08|09|10)$/.test(e.audit_finding)));

/* ---- the specific wording corrections ---- */
const by = id => er.errata.find(e => e.id === id);
ok("الله: the correction names the competing candidates and the non-derived position and does not settle the root", /و ل ه/.test(by("E-05").corrected) && /ل ي ه/.test(by("E-05").corrected) && /جامد/.test(by("E-05").corrected) && /unresolved/.test(by("E-05").corrected) && /scholarly decision/.test(by("E-05").corrected) && /superseded/.test(by("E-05").effect_on_recommendation));
ok("صراط: the correction says only that Maqayis refers to the sin letter and the entry was not located", /refers the reader to the sin letter/.test(by("E-06").corrected) && /not been located/.test(by("E-06").corrected) && /No classical index under .* is established/.test(by("E-06").corrected));
ok("the consonant-matching wording is corrected for both places", by("E-01").original.includes("consonant matching") && !by("E-01").corrected.includes("consonant matching") && by("E-02").original.includes("consonant matching") && !by("E-02").corrected.includes("consonant matching"));
ok("the corrections introduce no new scholarly conclusion (no root is selected in any corrected text)", er.errata.every(e => !/\b(select|assign|adopt)(s|ed)?\b[^.]*\bas the (QURRA )?root\b/i.test(e.corrected)));

/* ---- frozen records ---- */
const man = cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/history-manifest.js"), "--check"], { encoding: "utf8" });
ok("the frozen records match the manifest", man.status === 0, (man.stderr || "").slice(0, 200));
ok("the manifest covers every file the errata call historical", er.historical_records.files.every(f => manifest.files.some(m => m.path === f)));
{
  // proves the only edit made to the four pointer files is the pointer itself
  const strip = {
    "docs/lexical-review-batch1.md": s => s.replace(/\n> \*\*Errata:\*\*[^\n]*\n/, ""),
    "docs/lexical-review-batch1-audit.md": s => s.replace(/\n> \*\*Errata:\*\*[^\n]*\n/, ""),
    "data/qurra/review/lexical-review-batch1.json": s => s.replace(/ "errata": "[^\n]*\n/, ""),
    "data/qurra/review/lexical-review-batch1-audit.json": s => s.replace(/ "errata": "[^\n]*\n/, "")
  };
  ok("each pointer file differs from its pre-pointer original only by the pointer", Object.entries(strip).every(([f, fn]) => { const m = manifest.files.find(x => x.path === f); return m && m.pre_pointer_sha256 && sha(fn(txt(f))) === m.pre_pointer_sha256 && txt(f) !== fn(txt(f)); }));
}
ok("the original recommendations are still on record (item 7 is still select_existing_candidate in the frozen JSON)", rd("data/qurra/review/lexical-review-batch1.json").items.find(i => i.rank === 7).decision === "select_existing_candidate");
ok("the frozen queue snapshot still lists mulk-1 at rank 23 and 425 items", (() => { const q = rd("data/qurra/review/history/batch1/lexical-review-queue.json"); return q.items.length === 425 && q.items[22].id === "lrq-lemma-mulk-1"; })());

/* ---- applied corrections are what the errata say ---- */
{
  const lex = rd("data/lexicon/07-nouns-c.json").entries.find(e => e.lemma_id === "ins-1");
  const lem = new Map([...rd("data/qurra/lemmas.json").lemmas, ...rd("data/qurra/generated/lemmas.json").lemmas].map(l => [l.lemma_id, l]));
  ok("A-01: ins-1 keeps one candidate, status disputed, and has no root_alt", lex.root_alt === undefined && JSON.stringify(lem.get("ins-1").root.candidates) === JSON.stringify(["ء ن س"]) && lem.get("ins-1").root.status === "disputed" && lem.get("ins-1").root.root_id === null);
  ok("A-01: ن س ي was not added to ins-1, and insan-1 and nas-1 are unchanged", !lem.get("ins-1").root.candidates.includes("ن س ي") && JSON.stringify(lem.get("insan-1").root.candidates) === JSON.stringify(["ء ن س", "ن س ي"]) && JSON.stringify(lem.get("nas-1").root.candidates) === JSON.stringify(["ء ن س", "ن و س"]));
  const cc = rd("data/qurra/review/classical-crosscheck.json").findings;
  ok("A-02: only cc1-032 has a scope, and it is malak-1", cc.filter(f => f.applies_to !== undefined).map(f => f.review_id).join() === "cc1-032" && JSON.stringify(cc.find(f => f.review_id === "cc1-032").applies_to) === JSON.stringify(["malak-1"]));
  const q = rd("data/qurra/review/lexical-review-queue.json");
  const m = er.applied_infrastructure_corrections.find(a => a.measured_effect).measured_effect;
  ok("A-02: the items the errata say left the queue are not in the live queue, and nothing else changed membership", m.items_removed.every(i => !q.items.some(x => x.id === i.id)) && m.items_added.length === 0 && q.items.length === m.queue_items.after);
}
ok("the errata document is up to date (--check)", cp.spawnSync(process.execPath, [path.join(ROOT, "scripts/report/lexical-review-batch1-errata.js"), "--check"], { encoding: "utf8" }).status === 0);
ok("the errata keep the scholarly questions open and claim no verification", er.questions_left_open.length >= 7 && /no source page or quotation was independently verified/.test(md) && !/\bexpert_reviewed\b/.test(md) && /Questions left open/.test(md));
ok("withheld corrections are listed with reasons", er.withheld.length >= 4 && er.withheld.every(w => w.reason && w.what));

console.log("test-review-errata: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
