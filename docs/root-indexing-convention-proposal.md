# Proposal: indexing, etymology, root and proper names (open convention 10)

**Status: a proposal for discussion. Nothing here is adopted, nothing in production data is changed, and every point marked "scholarly approval" needs a qualified reviewer.** It builds on documents the project already has and does not replace them.

## 1. What the project already says

| Where | What it says |
|---|---|
| `docs/expert-review/STAGE_2A_11_EXPERT_SIGNOFF_CHECKLIST.md` (prepared, not sent) | Proposed definition: a QURRA root is the underlying radicals of a lemma's lexical base, reversing inflection and regular derivation, placed where classical lexicographers index it whenever the two agree. Where indexing and radical analysis differ, the radical analysis is displayed as `root` and the indexing heading is stored separately. "It is not a claim about historical or Proto-Semitic derivation." The protocol is **not frozen** and no root has been assigned under it. |
| `docs/expert-review/PILOT_REVIEW_PACKAGE.md` section 5 | "If radical analysis and lexicographic indexing differ, both are kept, not forced into one. Closed-class words have no root. A disputed lemma shows no root and lists candidates only." |
| `docs/morphology-conventions.md` section 3, item 10 | Open: "how lexicographic indexing (ء ح د) and radical analysis (و ح د) are to be stored together". Item 11 (reduplicated quadriliterals) is also open. Section 4: "Source indexing is evidence only." |
| `DATA_SCHEMA.md` section 6a | The model already has `lemma.root.source_indexing[]` (`{source_id, indexed_under, location?, note?}`), which can never carry a `root_id`, and root candidates of any allowed length. **No lemma in the current data uses `source_indexing`.** |
| Checklist section 10 (RED items) | Already asks reviewers about اسْم (Basran س م و, Kufan و س م), ابْن (ب ن و, ب ن ي, possibly ء ب ن; hamzat al-wasl), اللَّه (ء ل ه, و ل ه, ل ي ه, or non-derived جامد), إِبْلِيس (Arabic derivation or foreign name; NULL or DISPUTED?). |

So the separation exists on paper. What is missing is a decision on how the four notions below are recorded for the batch 1 items, and a reviewer's answer.

## 2. Four notions to keep apart

| Notion | What it is | Who asserts it | Status in the data | Batch 1 examples (facts from the cross-check) |
|---|---|---|---|---|
| **Dictionary source indexing** | The heading under which a lexicon discusses a word. It follows the lexicographer's filing convention. | The lexicon | Evidence only. `source_indexing[]` exists, unused | Maqayis files أحد under hamza and says the origin is waw (cc1-008). Mufradat discusses ابن in the entry headed بنى and states the origin بنو (cc1-012). Mufradat heads its entries كان and ماء by those spellings, not as كون and موه (pp. 730 and 784, read in the scan), and states the origin of ماء as موه inside the entry (cc1-046, cc1-095; see docs/classical-source-reconciliation.md, HS-08) |
| **Historical or etymological radical origin** | What a source says the word was derived from, possibly as one of several views. | The lexicographer, with an attribution ("it is said", a school) | Evidence; may be contested | الناس: three views (cc1-034). الإنسان: أنس, with نسي as a minority view (cc1-037). اسم: سمو, reported by Maqayis as "it is said" (cc1-005); Kufan view و س م is in the checklist |
| **Synchronic QURRA root** | The root QURRA assigns to the lemma under its own protocol, for a learner. | QURRA editors, after reviewer approval | `root.root_id` when assigned; `candidates` while `disputed` or `unresolved`. All current roots are provisional | None assigned under a frozen protocol |
| **Proper-name handling** | Whether a name takes a root, none, or an etymology note. | Protocol decision | Not decided. `null_policy` exists for closed-class words | آدم (cc1-022, cc1-023), إبليس (cc1-087, cc1-088), الله (cc1-001 to cc1-003) |

The checklist already commits to a rule of priority: radicals are displayed as the root, indexing is stored apart, and the root is not a claim about derivation. The distinction between *etymological origin* and *synchronic root* is therefore the one the project has not yet written down. A source's statement of origin can be evidence for a QURRA root, but it is not the root.

## 3. What a decision would have to settle (not settled here)

1. **Where origin evidence is recorded.** The model has a place for indexing (`source_indexing[]`) but no named place for a source's stated origin or competing views. Today such evidence lives in the cross-check findings and in `candidates`. Options for a reviewer to choose: keep it only in review data; add a note field on the root; or record it as additional `candidates` with a stated source. This is a data-model decision, not made here.
2. **When agreement is enough to assign.** The proposed definition says indexing and analysis are "placed" together when they agree. Whether agreement of the two books read so far (for example شيطان, ماء, قول, كون) is enough to move a root from `disputed` or `unresolved` to `provisional`, and what counts as sufficient evidence, is a protocol question (checklist N2 and D1).
3. **The four-radical cases** are outside batch 1 but follow the same logic: ز ل ز ل, و س و س and د م د م stay candidates, with the doubled triliteral kept as an alternative, until EC-Q is answered. Nothing here reduces them.

## 4. Proper names: options, not a choice

| Option | Effect | Cost |
|---|---|---|
| A. **No root, etymology note.** Names are `null_policy`, like closed-class words, and the classical association is a note | Simple; avoids asserting a root for non-Arabic or disputed names | Learners lose the link to related words (for example بلس) |
| B. **Root, status `disputed`.** The classical derivation is a candidate, shown as contested | Keeps the link; honest about the dispute | A "disputed" label can read as a scholarly dispute when only the name's origin is uncertain |
| C. **Root assigned where the sources agree.** Case by case | Maximum information | Needs a classical consensus that the recorded evidence does not show (cc1-022, cc1-023, cc1-087) |

Facts that bear on the choice, each from the cross-check:

- **آدم:** both books explain the name by association with أدم (surface or skin of the earth) and neither fixes a root (cc1-022, cc1-023). Mufradat lists several explanations. Current record: root `unresolved`, no candidate.
- **إبليس:** both books give a derivation from بلس (despair). Mufradat introduces it as "it is said", and Maqayis writes "as if he despaired of God's mercy" (cc1-087, cc1-088). Current record: `disputed` with the single candidate ب ل س. The checklist asks whether "foreign name" is a position to record.
- **الله:** both books index it under أله with the idea of the one worshipped; Maqayis says the derivation from وله does not belong to this root, and Mufradat reports derivations from وله and لاه as "it is said" (cc1-001, cc1-002). The checklist lists the position "non-derived (جامد)" and asks whether QURRA could cite it instead of a root. Current record: `unresolved` with the single candidate ء ل ه. The divine name is also the subject of the lemma-identity question against إله (conventions section 3, items 8 and 14).

## 5. How this applies to the batch 1 items (a mapping, not a decision)

| Item | Notion that decides it | Scholarly approval needed for |
|---|---|---|
| أحد | indexing (hamza) against stated origin (waw) | whether the stated origin is the QURRA root, and the storage of the index heading |
| ابن / بني | indexing under بنى, stated origin بنو | the same, plus the checklist's "possibly ء ب ن" and the effect of hamzat al-wasl |
| الله | origin views and the non-derived position | whether a divine name takes a root at all; the lemma split from إله |
| آدم, إبليس | proper-name handling | the proper-name option (section 4) |
| اسم | origin views (Basran, Kufan) | which school's analysis QURRA records as root or candidate, and reading the وسم entries first |
| ناس, ملك (angel), نساء | contested or unsupported origin | whether a candidate list may name a view only one source records |
| صراط | indexing against spelling | how a letter substitution (ص/س) is recorded: indexing note, variant, or candidate |

## 6. Questions that need qualified scholarly approval

1. May a source's stated origin ("the origin is X") be treated as the radical analysis for a QURRA root when the source files the word under a different heading?
2. Is agreement of Mufradat and Maqayis sufficient for a provisional root, or is a wider set of lexica required (checklist N2)?
3. How should a minority or contested derivation be recorded: as a candidate, or only as a note?
4. Do proper names take roots? If so, under what evidence?
5. For الله specifically: is "non-derived (جامد)" a recognised position that QURRA should record in place of a root, and how does it relate to ء ل ه?
6. For ابن: is the ء ب ن candidate from the checklist attested, and does hamzat al-wasl change the radical analysis?
7. For اسم: does the Kufan analysis (و س م) belong in the candidate list?

## 7. What this document does not do

- It adopts no convention and gives no instruction to change a record.
- It does not choose between the four options in section 4.
- It does not mark anything `expert_reviewed`.
- It does not reduce any four-radical root, and it creates no root ز ل ل.
