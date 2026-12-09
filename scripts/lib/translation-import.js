"use strict";
/* ==========================================================================
   Generic, validated import of a full-ayah translation into QURRA's existing translation
   architecture (data/translations/editions.json + <translation_id>.json + alignment report).

   It never decides whether a source may be used: scripts/import/import-translation.js refuses a
   source that data/sources.json does not list as CLEAR and in_use. This library only guarantees
   that whatever is imported is complete in its metadata, aligned by (surah, ayah) identity and
   honest about gaps. Nothing is guessed: a merged or missing ayah stays out and is reported.
   ========================================================================== */
const crypto = require("crypto");
const { alignAyahs } = require("./ayah-alignment");

/** Metadata every imported edition must carry (attribution and update policy are not optional). */
const REQUIRED_META = ["translation_id", "language", "title", "translator", "publisher", "source_id", "source_url",
  "version", "licence", "attribution", "release_date", "update_policy"];

class ImportError extends Error {
  constructor(problems) { super("translation import refused:\n  - " + problems.join("\n  - ")); this.problems = problems; }
}

const sha256 = buf => crypto.createHash("sha256").update(buf).digest("hex");

/** QuranEnc-style JSON (`{result:[{sura, aya, translation}]}` or the bare array) -> source records. */
function parseSuraAyaJson(json) {
  const list = Array.isArray(json) ? json : (json && (json.result || json.translations || json.records)) || [];
  return list.map((r, i) => ({
    ref: `source#${i + 1}`,
    surah: Number(r.sura !== undefined ? r.sura : r.surah),
    ayah: Number(r.aya !== undefined ? r.aya : r.ayah),
    text: r.translation !== undefined ? r.translation : r.text,
    entries: r.entries
  }));
}

/**
 * @param {object} o  { meta, records, qurraAyahs, raw?, expectedSha256?, requireFull? }
 *   records     [{ref?, surah, ayah, text, entries?}]
 *   raw         the original source bytes (Buffer); its hash is recorded and, when expectedSha256 is given, verified
 *   requireFull refuse unless every QURRA ayah has an exact match (default: gaps are reported, not fatal)
 * @returns {{out, report, rep}}  the edition file and the alignment report, in the formats of the existing editions
 */
function buildTranslationEdition(o) {
  const problems = [];
  const meta = o.meta || {};
  REQUIRED_META.forEach(k => { if (typeof meta[k] !== "string" || !meta[k].trim()) problems.push(`metadata "${k}" is missing or empty`); });
  if (meta.release_date && !/^\d{4}-\d{2}-\d{2}$/.test(meta.release_date)) problems.push(`metadata "release_date" must be YYYY-MM-DD, got "${meta.release_date}"`);

  let sha = null;
  if (o.raw !== undefined) {
    sha = sha256(o.raw);
    if (o.expectedSha256 && sha !== o.expectedSha256) problems.push(`SHA-256 mismatch: expected ${o.expectedSha256}, got ${sha}`);
  } else if (o.expectedSha256) problems.push("an expected SHA-256 was given but no raw source bytes were supplied");

  const ayahs = o.qurraAyahs || [];
  const bySurah = new Map();
  ayahs.forEach(a => bySurah.set(a.surah, (bySurah.get(a.surah) || 0) + 1));
  const records = o.records || [];
  records.forEach(r => {
    const ref = r.ref || `${r.surah}:${r.ayah}`;
    if (!Number.isInteger(r.surah) || r.surah < 1 || r.surah > 114) problems.push(`invalid surah "${r.surah}" in ${ref}`);
    else if (!Number.isInteger(r.ayah) || r.ayah < 1) problems.push(`invalid ayah "${r.ayah}" in ${ref}`);
    if (typeof r.text !== "string" || !r.text.trim()) problems.push(`empty text in ${ref}`);
    else if (/�/.test(r.text)) problems.push(`corrupted text (U+FFFD) in ${ref}`);
  });

  const rep = alignAyahs(records, ayahs, { declaredCounts: o.declaredCounts });
  rep.extra.forEach(x => problems.push(`ayah ${x.ayah_id} (${x.ref}) does not exist in QURRA's ayah list`));
  rep.duplicates.forEach(d => problems.push(`duplicate records for ${d.ayah_id}: ${d.refs.join(", ")}`));
  if (o.requireFull && rep.unresolved_ayahs.length) problems.push(`${rep.unresolved_ayahs.length} ayahs have no exact match (first: ${rep.unresolved_ayahs.slice(0, 5).join(", ")})`);
  if (problems.length) throw new ImportError(problems);

  const byId = new Map(records.map(r => [`${r.surah}:${r.ayah}`, r]));
  const out = {
    translation_id: meta.translation_id, source_id: meta.source_id, source_sha256: sha, version: meta.version,
    _comment: "Produced by scripts/lib/translation-import.js; source text verbatim. Ayahs not listed here are unresolved (see the alignment report) and are not guessed.",
    records: rep.exact.map(id => ({ ayah_id: id, text: byId.get(id).text }))
  };
  const report = {
    translation_id: meta.translation_id, source_sha256: sha, summary: rep.summary,
    unresolved_ayahs: rep.unresolved_ayahs, numbering_mismatch: rep.numbering_mismatch, missing: rep.missing, extra: rep.extra,
    duplicates: rep.duplicates, count_mismatch: rep.count_mismatch, basmala: rep.basmala, normalization: rep.normalization
  };
  return { out, report, rep };
}

module.exports = { buildTranslationEdition, parseSuraAyaJson, ImportError, REQUIRED_META, sha256 };
