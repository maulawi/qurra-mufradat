#!/usr/bin/env node
"use strict";
/* Integrity manifest for the frozen lexical review batch 1 records (READ-ONLY unless --write).

   Batch 1, its audit, the homograph cues and the queue as it stood when batch 1 was chosen are historical records.
   Their corrections live in the errata, not in the files. This script records the sha256 of each (line endings
   normalised to LF) and fails the check if any has changed. To change a frozen file on purpose, edit it, run with
   --write, and explain the change in the errata.

   `pre_pointer_sha256` gives the hash each of four files had before the one-line pointer to the errata was added.

   Usage: node scripts/report/history-manifest.js [--write|--check] */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const ROOT = path.resolve(__dirname, "..", "..");
const MANIFEST = path.join(ROOT, "data", "qurra", "review", "history", "batch1", "MANIFEST.json");
const FROZEN = [
  "data/qurra/review/history/batch1/lexical-review-queue.json",
  "data/qurra/review/history/batch1/lexical-review-queue.md",
  "data/qurra/review/lexical-review-batch1.json",
  "docs/lexical-review-batch1.md",
  "data/qurra/review/lexical-review-batch1-homograph-cues.json",
  "data/qurra/review/lexical-review-batch1-audit-input.json",
  "data/qurra/review/lexical-review-batch1-audit.json",
  "docs/lexical-review-batch1-audit.md"
];
const PRE_POINTER = {
  "docs/lexical-review-batch1.md": "f270bc4b6c892ffc1ec77d23be387c35c475ac20190ff9cf5aefa21f21eb20a0",
  "docs/lexical-review-batch1-audit.md": "c6e2ddd9d5cadbd17c5220a4b813f4aca9ffb60fc5648a1d5a1283190acc0318",
  "data/qurra/review/lexical-review-batch1.json": "025d4aedf309a62cd4401f188044f240e70f2229b95eb4219179dc8c5dd9cf2b",
  "data/qurra/review/lexical-review-batch1-audit.json": "19b498f5a9d717a4da847144e937b428513947bc5d5cefa66d21a2aa1624aa45"
};
const hash = f => crypto.createHash("sha256").update(fs.readFileSync(path.join(ROOT, f), "utf8").replace(/\r\n/g, "\n")).digest("hex");
function build() {
  return { schema: "qurra-history-manifest/1", note: "sha256 of each frozen batch 1 record, line endings normalised to LF. See scripts/report/history-manifest.js.",
    files: FROZEN.map(f => ({ path: f, sha256: hash(f), ...(PRE_POINTER[f] ? { pre_pointer_sha256: PRE_POINTER[f] } : {}) })) };
}
if (require.main === module) {
  if (process.argv.includes("--write")) { fs.writeFileSync(MANIFEST, JSON.stringify(build(), null, 1) + "\n"); console.log("wrote " + path.relative(ROOT, MANIFEST)); }
  else {
    if (!fs.existsSync(MANIFEST)) { console.error("missing " + path.relative(ROOT, MANIFEST)); process.exit(1); }
    const m = JSON.parse(fs.readFileSync(MANIFEST, "utf8"));
    const bad = FROZEN.filter(f => { const r = m.files.find(x => x.path === f); return !r || r.sha256 !== hash(f); });
    if (bad.length) { bad.forEach(f => console.error("FROZEN RECORD CHANGED: " + f)); process.exit(1); }
    console.log("frozen batch 1 records: unchanged");
  }
}
module.exports = { FROZEN, hash };
