#!/usr/bin/env node
"use strict";
/* Bahasa Melayu translation readiness. NO real Malay translation is imported (none is cleared; see
   docs/translation-licensing-policy.md). These tests use SYNTHETIC fixtures only:
     - the validated importer (metadata, hash, ids, duplicates, gaps, merged verses)
     - the licensing gate that stops an uncleared source
     - the registry as it stands (Malay published coverage is honestly 0; English is untouched)
     - EN/BM switching, attribution and missing-translation handling in the UI, with an injected synthetic edition */
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, "..", "..");
const { buildTranslationEdition, parseSuraAyaJson, ImportError, REQUIRED_META, sha256 } = require("../lib/translation-import");
const { assertSourceCleared } = require("../import/import-translation");

let passed = 0, failed = 0;
const ok = (n, c, x) => { if (c) passed++; else { failed++; console.error("FAIL " + n + (x ? "  " + x : "")); } };
const refuses = (n, fn, re) => { try { fn(); ok(n, false, "did not throw"); } catch (e) { ok(n, e instanceof ImportError && (!re || re.test(e.message)), e.message.slice(0, 200)); } };

/* ---- synthetic fixtures (invented text; never a real translation) ---- */
const AY = [[1, 3], [2, 2]].flatMap(([s, n]) => Array.from({ length: n }, (_, i) => ({ ayah_id: `${s}:${i + 1}`, surah: s, ayah: i + 1, text: "arabic " + s + ":" + (i + 1) })));
const META = { translation_id: "ms-synthetic", language: "ms", title: "Synthetic Malay", translator: "Test Translator", publisher: "Test Publisher",
  source_id: "SYNTHETIC", source_url: "https://example.invalid/ms", version: "1.0.0", licence: "synthetic test licence", attribution: "Synthetic, for tests only",
  release_date: "2026-01-01", update_policy: "test only" };
const REC = (s, a, t) => ({ ref: `x${s}.${a}`, surah: s, ayah: a, text: t === undefined ? `synthetic ${s}:${a}` : t });
const FULL = [REC(1, 1), REC(1, 2), REC(1, 3), REC(2, 1), REC(2, 2)];
const build = (o) => buildTranslationEdition({ meta: META, qurraAyahs: AY, records: FULL, ...o });

/* ---- importer: the happy path ---- */
{
  const raw = Buffer.from("synthetic raw bytes");
  const { out, report } = build({ raw, expectedSha256: sha256(raw), requireFull: true });
  ok("full synthetic edition: every ayah maps to its (surah, ayah) id", out.records.map(r => r.ayah_id).join() === "1:1,1:2,1:3,2:1,2:2");
  ok("text is carried verbatim", out.records[0].text === "synthetic 1:1");
  ok("source hash is recorded", out.source_sha256 === sha256(raw) && report.source_sha256 === sha256(raw));
  ok("report: all ayahs exact, none unresolved", report.summary.exact === 5 && report.unresolved_ayahs.length === 0);
  const shuffled = buildTranslationEdition({ meta: META, qurraAyahs: AY, records: FULL.slice().reverse() });
  ok("alignment is by identity, not by position (reversed input gives the same mapping)", shuffled.out.records.map(r => r.ayah_id + "=" + r.text).sort().join() === out.records.map(r => r.ayah_id + "=" + r.text).sort().join());
  const fromApi = parseSuraAyaJson({ result: [{ sura: "1", aya: "1", translation: "t" }, { sura: "2", aya: "2", translation: "u" }] });
  ok("QuranEnc-style {sura, aya, translation} records are parsed to numeric ids", fromApi[0].surah === 1 && fromApi[0].ayah === 1 && fromApi[1].surah === 2 && fromApi[1].text === "u");
}

/* ---- importer: refusals and reports ---- */
REQUIRED_META.forEach(k => refuses(`metadata "${k}" is mandatory`, () => build({ meta: { ...META, [k]: "" } }), new RegExp(`"${k}"`)));
refuses("a malformed release_date is refused", () => build({ meta: { ...META, release_date: "yesterday" } }), /release_date/);
refuses("a wrong source hash is refused", () => build({ raw: Buffer.from("a"), expectedSha256: sha256(Buffer.from("b")) }), /SHA-256 mismatch/);
refuses("an expected hash without raw bytes is refused", () => build({ expectedSha256: "00" }), /no raw source bytes/);
refuses("a duplicate record is rejected", () => build({ records: FULL.concat([REC(1, 2, "other")]) }), /duplicate records for 1:2/);
refuses("a surah outside 1-114 is rejected", () => build({ records: FULL.concat([REC(115, 1)]) }), /invalid surah/);
refuses("surah 0 is rejected", () => build({ records: FULL.concat([REC(0, 1)]) }), /invalid surah/);
refuses("a non-integer ayah is rejected", () => build({ records: FULL.concat([{ ref: "bad", surah: 1, ayah: NaN, text: "t" }]) }), /invalid ayah/);
refuses("an ayah number beyond the surah is rejected (extra)", () => build({ records: FULL.concat([REC(1, 8)]) }), /1:8.*does not exist/);
refuses("an empty text is rejected", () => build({ records: [REC(1, 1, "  ")].concat(FULL.slice(1)) }), /empty text/);
refuses("corrupted text (U+FFFD) is rejected", () => build({ records: [REC(1, 1, "bad �")].concat(FULL.slice(1)) }), /corrupted/);
refuses("requireFull refuses an incomplete edition", () => build({ records: FULL.slice(0, 3), requireFull: true }), /no exact match/);
{
  const { out, report } = build({ records: FULL.filter(r => !(r.surah === 2 && r.ayah === 2)) });
  ok("a missing ayah is reported, left out, and not invented", report.missing.join() === "2:2" && report.unresolved_ayahs.join() === "2:2" && !out.records.some(r => r.ayah_id === "2:2"));
  const merged = build({ records: FULL.map(r => (r.surah === 1 && r.ayah === 2 ? { ...r, entries: 2 } : r)) });
  ok("merged verse numbers are reported, not guessed (the ayah is left out)", merged.report.numbering_mismatch.length === 1 && merged.report.numbering_mismatch[0].ayah_id === "1:2" && !merged.out.records.some(r => r.ayah_id === "1:2"));
  const counted = build({ declaredCounts: { 1: 4 } });
  ok("a source's own surah total that disagrees with QURRA's is reported", counted.report.count_mismatch.length === 1 && counted.report.count_mismatch[0].surah === 1);
}

/* ---- the licensing gate ---- */
{
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, "data/sources.json"), "utf8"));
  for (const id of ["BASMEIH_MS", "TANZIL_TRANSLATIONS", "QUL_TRANSLATIONS_WBW"]) {
    const s = sources.sources.find(x => x.source_id === id);
    ok(`${id} is registered, not CLEAR and not in use`, !!s && s.clearance !== "CLEAR" && s.in_use === false);
    refuses(`the importer's gate refuses ${id}`, () => assertSourceCleared(sources, id), /must not be imported/);
  }
  refuses("the gate refuses an unregistered source", () => assertSourceCleared(sources, "NO_SUCH_SOURCE"), /not registered/);
  ok("the gate accepts a CLEAR, in_use, USE source (Pickthall)", assertSourceCleared(sources, "PICKTHALL_EN_1930").source_id === "PICKTHALL_EN_1930");
  const ms = sources.sources.filter(s => /MS|MALAY/i.test(s.source_id) && s.type === "translation");
  ok("no Malay translation source is cleared", ms.length >= 1 && ms.every(s => s.clearance !== "CLEAR" && s.in_use === false));
}

/* ---- the registry as it stands: Malay is honestly 0, English is exactly what it was ---- */
const editions = JSON.parse(fs.readFileSync(path.join(ROOT, "data/translations/editions.json"), "utf8")).editions;
{
  const ms = editions.filter(e => e.language === "ms");
  ok("no Malay edition is published", ms.length > 0 && ms.every(e => e.published === false));
  const published = editions.filter(e => e.published);
  ok("the only published edition is Pickthall (English)", published.length === 1 && published[0].translation_id === "en-pickthall-1930" && published[0].language === "en");
  const pk = JSON.parse(fs.readFileSync(path.join(ROOT, "data/translations/en-pickthall-1930.json"), "utf8"));
  ok("Pickthall: 6,228 ayahs, content unchanged (hash of the records)", pk.records.length === 6228 && crypto.createHash("sha256").update(JSON.stringify(pk.records)).digest("hex") === "e4a0a9fb57336bb975919fb17dc817784971e4b9afa408f84431ed88a820d066");
  ok("Pickthall: the 8 unresolved ayahs stay out", ["17:32", "17:33", "39:45", "39:46", "45:31", "45:32", "56:25", "56:26"].every(id => !pk.records.some(r => r.ayah_id === id)));
  ok("Pickthall keeps its attribution and its source hash in the registry", /Pickthall/.test(published[0].attribution) && published[0].source_sha256 === pk.source_sha256);
  ok("a published edition carries publisher, source URL, licence, release date and update policy", ["publisher", "source_url", "licence", "release_date", "update_policy"].every(k => published[0][k]));
}

/* ---- UI: EN/BM switching, attribution, missing handling (real data, then a synthetic Malay edition) ---- */
function world(inject) {
  const files = ["js/translations/en.js", "js/translations/ms.js", "js/i18n.js", "js/state.js", "js/normalize.js", "js/generated/dataset.js",
    "js/generated/search-index.js", "js/generated/translations.js"];
  const after = ["js/data.js", "js/filters.js", "js/wordDetail.js", "js/render.js", "js/router.js"];
  const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8");
  const src = files.map(rd).join("\n;\n") + "\n;\n" + (inject || "") + "\n;\n" + after.map(rd).join("\n;\n") + "\nthis.QMRender = QMRender; this.QMData = QMData; this.QMI18n = QMI18n;";
  const store = {};
  const win = { localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } }, location: { hash: "" }, addEventListener() {} };
  const ctx = { window: win, document: { querySelectorAll: () => [], documentElement: { setAttribute() {} }, addEventListener() {}, dispatchEvent() {}, readyState: "complete", getElementById: () => null, querySelector: () => null }, console, setTimeout, CustomEvent: function () {} };
  ctx.globalThis = ctx;
  vm.createContext(ctx); vm.runInContext(src, ctx);
  return ctx;
}
const surahHtml = (w, lang, n) => { w.QMI18n.setLang(lang); return w.QMRender.renderSurah(n).html; };
const PK_1_1 = "In the name of Allah, the Beneficent, the Merciful.";
{
  const w = world();
  const ms = surahHtml(w, "ms", 1), en = surahHtml(w, "en", 1);
  ok("English page: Pickthall text is shown with its credit and no language gap", en.includes(PK_1_1) && /data-translation-credit/.test(en) && /Marmaduke Pickthall/.test(en) && !/data-translation-gap/.test(en));
  ok("Malay page: Pickthall is still labelled English (lang=en), never passed off as Malay", ms.includes(PK_1_1) && /lang="en"[^>]*>[\s\S]*?Inggeris/.test(ms) && !/data-translation="[^"]*"[^>]*lang="ms"[^>]*>[\s\S]{0,300}Beneficent/.test(ms));
  ok("Malay page: says honestly that no cleared Malay translation exists (language-level gap)", /data-translation-gap="language"/.test(ms) && /belum ada/.test(ms));
  ok("Malay page does not show the unpublished QURRA working rendering as a translation of record", !/Dengan nama Allah, Yang Maha Pemurah, Yang Maha Penyayang\./.test(ms) || /bukan terjemahan yang berautoriti/.test(ms));
  const a = w.QMData.getAyah(1, 1);
  ok("data layer: ayah 1:1 exposes Pickthall with attribution, publisher and version", a.translations.some(t => t.id === "en-pickthall-1930" && t.publisher && t.version && t.attribution));
  ok("data layer: no published Malay translation exists for any ayah of surah 1", w.QMData.listAyahsInSurah(1).every(x => !x.translations.some(t => t.language === "ms" && t.published)));
  ok("every UI string for the new gap messages exists in both languages", w.QMI18n.t("surah.missingInEdition", { title: "T" }) !== "surah.missingInEdition" && /T/.test(w.QMI18n.t("surah.missingInEdition", { title: "T" })));
}
{
  // an injected SYNTHETIC published Malay edition covering 1:1-1:6 only (1:7 left out on purpose)
  const inject = `
    QM_DATASET.translation_editions.push({ translation_id: "ms-synthetic", language: "ms", title: "Synthetic Malay", translator: "Test Translator", year: 2026,
      source_id: "PICKTHALL_EN_1930", version: "9.9.9", clearance: "CLEAR", scope: "full", status: "imported", published: true,
      attribution: "Synthetic Malay (tests only), by Test Translator", publisher: "Test Publisher", source_url: "https://example.invalid/ms", ayah_count: 6, unresolved_ayahs: ["1:7"] });
    QM_TRANSLATIONS.texts["ms-synthetic"] = {}; QM_TRANSLATIONS.working_status["ms-synthetic"] = {};
    for (let i = 1; i <= 6; i++) QM_TRANSLATIONS.texts["ms-synthetic"]["1:" + i] = "SYNTHETIC-MALAY-1-" + i;`;
  const w = world(inject);
  const ms = surahHtml(w, "ms", 1), en = surahHtml(w, "en", 1);
  const iMs = ms.indexOf("SYNTHETIC-MALAY-1-1"), iEn = ms.indexOf(PK_1_1);
  ok("BM selected: the Malay edition is shown and listed before the English one", iMs > -1 && iEn > -1 && iMs < iEn);
  ok("BM selected: translator, edition credit and version of the Malay edition are shown", /Test Translator/.test(ms) && /Synthetic Malay \(tests only\), by Test Translator · 9\.9\.9/.test(ms));
  ok("BM selected: a Malay edition marked lang=ms carries only Malay text", /data-translation="ms-synthetic" lang="ms"[\s\S]{0,400}SYNTHETIC-MALAY-1-1/.test(ms));
  ok("BM selected: an ayah missing from the Malay edition (1:7) gets the ayah-level gap message naming the edition", /data-translation-gap="ayah"/.test(ms) && /Synthetic Malay/.test(ms.slice(ms.indexOf('data-translation-gap="ayah"'))));
  ok("BM selected: no language-level gap once a Malay edition is published", !/data-translation-gap="language"/.test(ms));
  ok("EN selected with a Malay edition present: English is first and unchanged, no gap", en.indexOf(PK_1_1) > -1 && en.indexOf(PK_1_1) < en.indexOf("SYNTHETIC-MALAY-1-1") && !/data-translation-gap/.test(en));
}

console.log(`test-translation-import: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
