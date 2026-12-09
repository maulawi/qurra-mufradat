"use strict";
/* Imports a full-ayah translation from a staged source file into data/translations/.

   Usage:
     node scripts/import/import-translation.js --meta <meta.json> --raw <source.json> [--sha256 <hex>] [--require-full] [--check]

   <meta.json> carries the edition metadata (see REQUIRED_META in scripts/lib/translation-import.js).
   <source.json> is the source as downloaded (kept OUTSIDE git until the source is cleared; the SHA-256 is recorded).

   This tool REFUSES unless the edition's source_id is listed in data/sources.json as CLEAR, in_use, with
   gate.decision USE. No translation has been cleared for Bahasa Melayu yet (docs/translation-licensing-policy.md),
   so running it for Malay is expected to stop at that gate.

   After a successful run, register the edition in data/translations/editions.json (published only once
   everything is reviewed) and run: node scripts/build.js */
const fs = require("fs");
const path = require("path");
const { buildTranslationEdition, parseSuraAyaJson, ImportError } = require("../lib/translation-import");
const { formatAyahReport } = require("../lib/ayah-alignment");

const ROOT = path.join(__dirname, "..", "..");
const arg = n => { const i = process.argv.indexOf("--" + n); return i > -1 ? process.argv[i + 1] : undefined; };

/** The licensing gate, independent of the metadata the caller supplies. */
function assertSourceCleared(sources, sourceId) {
  const s = (sources.sources || sources).find(x => x.source_id === sourceId);
  if (!s) throw new ImportError([`source_id "${sourceId}" is not registered in data/sources.json`]);
  if (s.clearance !== "CLEAR" || s.in_use !== true || !s.gate || s.gate.decision !== "USE") {
    throw new ImportError([`source "${sourceId}" is ${s.clearance} / gate ${s.gate && s.gate.decision}: its text must not be imported until it is CLEAR and in_use with written evidence`]);
  }
  return s;
}

function run() {
  const metaPath = arg("meta"), rawPath = arg("raw");
  if (!metaPath || !rawPath) throw new Error("usage: import-translation.js --meta <meta.json> --raw <source.json> [--sha256 <hex>] [--require-full] [--check]");
  const meta = JSON.parse(fs.readFileSync(metaPath, "utf8"));
  assertSourceCleared(JSON.parse(fs.readFileSync(path.join(ROOT, "data/sources.json"), "utf8")), meta.source_id);
  const raw = fs.readFileSync(rawPath);
  const ayahs = JSON.parse(fs.readFileSync(path.join(ROOT, "data/qurra/ayahs.json"), "utf8")).ayahs;
  const { out, report, rep } = buildTranslationEdition({
    meta, raw, expectedSha256: arg("sha256"), requireFull: process.argv.includes("--require-full"),
    qurraAyahs: ayahs, records: parseSuraAyaJson(JSON.parse(raw.toString("utf8")))
  });
  console.log(formatAyahReport(rep));
  const files = [[path.join(ROOT, "data/translations", meta.translation_id + ".json"), JSON.stringify(out, null, 1) + "\n"],
    [path.join(ROOT, "data/translations", meta.translation_id + ".alignment.json"), JSON.stringify(report, null, 1) + "\n"]];
  for (const [p, s] of files) {
    if (process.argv.includes("--check")) { if (!fs.existsSync(p) || fs.readFileSync(p, "utf8") !== s) { console.error("STALE: " + path.relative(ROOT, p)); process.exitCode = 1; } }
    else { fs.writeFileSync(p, s); console.log("wrote " + path.relative(ROOT, p)); }
  }
}

if (require.main === module) {
  try { run(); } catch (e) { console.error(e instanceof ImportError ? e.message : e.stack || e.message); process.exitCode = 1; }
}
module.exports = { assertSourceCleared };
