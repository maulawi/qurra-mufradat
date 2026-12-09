# Ayah translations: licensing policy and import infrastructure

This document sets the rules a Qur'an translation edition must meet before QURRA stores or shows it, and describes the tooling that enforces them.

It is about **Qur'an translation editions** (the meaning of an ayah in another language). It is not about the English and Bahasa Melayu **interface** strings in `js/translations/en.js` and `js/translations/ms.js`, which are QURRA's own.

## 1. Where QURRA stands

| Language | Published edition | Coverage |
|---|---|---|
| English | Marmaduke Pickthall, *The Meaning of the Glorious Koran* (1930), public domain (`en-pickthall-1930`) | 6,228 of 6,236 ayahs. Eight stay blank: 17:32-33, 39:45-46, 45:31-32, 56:25-26. The source merges each pair under one verse number, so the importer did not split them, and no text is written to fill them. |
| Bahasa Melayu | **None** | No Malay edition is cleared. The Malay interface says so instead of showing a Malay translation. |

QURRA's unpublished working renderings (`en-qurra-working`, `ms-qurra-working`) are prototypes. They are never presented as a translation of record.

## 2. Licensing requirements for a new edition

1. **Preferred licences:** CC BY 4.0 or CC0.
2. **Commercial redistribution must be explicit.** QURRA may be distributed commercially, so the licence or a written permission must say that commercial redistribution is allowed. A page that says nothing about commercial use does not grant it.
3. **CC BY-ND** may be considered only for unchanged, verbatim redistribution, and only after reviewing its conditions. The importer stores text verbatim. Any normalisation beyond that would count as a modification.
4. **Non-commercial-only licences** (for example CC BY-NC, or "for non-commercial purposes only") are **not suitable** for QURRA.
5. **Being downloadable is not a licence.** A file that is public, offered through an API, or copied on many sites is not thereby open. Check who holds the rights in the translation itself, not only the terms of the site that hosts it. An aggregator's terms do not help unless the aggregator can show the rights holder allowed it to sublicense.
6. **Other licences** (share-alike, custom terms, API terms of service) need a separate written review before any import.

Every edition must record these fields. Where each one is stored:

| Requirement | Recorded in |
|---|---|
| Named translator | `editions.json`: `translator` |
| Publisher | `editions.json`: `publisher` |
| Edition / version | `editions.json`: `version` (and `release_date`, YYYY-MM-DD) |
| Source URL | `editions.json`: `source_url`; `sources.json`: `url` |
| Licence | `editions.json`: `licence`; `sources.json`: `licence`, `licence_url` |
| Attribution requirements | `editions.json`: `attribution` (the credit shown in the app); `sources.json`: `gate.attribution` |
| Verification status | `sources.json`: `licence_status`, `clearance`, `gate.decision`, with the evidence in `notes` |
| Source file identity | `editions.json`: `source_sha256` |
| How it is kept current | `editions.json`: `update_policy` |

## 3. The import gate

`scripts/import/import-translation.js` refuses to import a source unless `data/sources.json` lists it with **`clearance: "CLEAR"`, `in_use: true` and `gate.decision: "USE"`**. Set those values only when the written evidence is in hand, and record that evidence in the entry's `licence` and `notes`.

A source that is CONDITIONAL, UNCLEAR, NOT_CLEARED, PENDING_CLARIFICATION or unregistered is refused, whatever metadata the caller supplies.

## 4. Infrastructure

- **Registry.** `data/translations/editions.json` lists each edition. An edition's text is in `data/translations/<translation_id>.json` (`records: [{ayah_id, text}]`), and its alignment report is in `<translation_id>.alignment.json`.
- **Validation** (`scripts/lib/validate.js`, run by `npm run validate`):
  - A published edition must be CLEAR, must not be a draft, and must record `publisher`, `source_url`, `licence`, `release_date` and `update_policy`.
  - When the registry gives a `source_sha256`, the edition file's hash must match it.
- **Importer.** `scripts/lib/translation-import.js` is the library and `scripts/import/import-translation.js --meta <meta.json> --raw <source.json> [--sha256 <hex>] [--require-full] [--check]` is the command. It:
  - requires the full metadata and verifies and records the source's SHA-256;
  - aligns records by (surah, ayah) identity, never by position;
  - rejects duplicate, invalid or non-existent ayah ids and empty or corrupted text;
  - reports missing ayahs and merged verse numbers and leaves them out, never guessing or generating text;
  - writes the edition file and its alignment report in the formats above.
- **Staging.** A raw source file is kept outside git in `staging/`, which is ignored, and is identified only by its hash.
- **Display:**
  - Only editions in the interface language are shown. The English interface shows the English Pickthall edition.
  - The Malay interface shows only a Malay translation edition, and only when one is available and cleared for use. When none is, it shows the Malay-language notice that no Malay translation is available.
  - There is no automatic cross-language fallback: an edition in one language is never shown in place of a missing translation in another.
  - A published edition shows its credit line and version.
  - If no edition is published in the reader's language, the page says so. If the reader's edition lacks a particular ayah, the page names the edition and says the ayah has no text there.
- **Tests.** `scripts/tests/test-translation-import.js` covers the importer, the licensing gate, the registry and the language handling in the UI. It uses invented fixture text only, never a real translation. The browser check in `scripts/tests/browser/browser-juz-analysis.js` covers switching between the English and Malay interfaces.

## 5. Adding an edition once it is cleared

1. Record the source in `data/sources.json` with the written evidence. Set `CLEAR`, `in_use: true` and `gate.decision: "USE"`.
2. Put the raw file in `staging/` and write a `meta.json` with every field in section 2.
3. Run the importer with `--sha256` and `--require-full`. Review the alignment report.
4. Register the edition in `data/translations/editions.json`. Use `published: true` only after review.
5. Run `npm run build`, `npm test`, `npm run check` and `npm run validate`, then the browser suite.
