"use strict";
/* Which lemmas a classical cross-check finding counts against.

   A finding lists the lemma ids it was written about (`lemma_id`, a string or an array). Some findings are
   family-level: they list several lemmas although the evidence concerns only one of them (for example cc1-032 is
   about the angel word and also lists the king, owner and dominion lemmas). Such a finding may carry an optional
   `applies_to` array naming the lemmas it really concerns.

   - `applies_to` present: the finding counts as a flag only for the lemmas it names.
   - `applies_to` absent: the finding counts for every lemma it lists (the original behaviour; no scope is inferred).
   Listing and evidence are unaffected: a finding still appears in the evidence of every lemma it lists. */
function listedLemmas(finding) { return [].concat(finding.lemma_id || []); }
function appliesTo(finding, lemmaId) {
  if (Array.isArray(finding.applies_to)) return finding.applies_to.includes(lemmaId);
  return listedLemmas(finding).includes(lemmaId);
}
module.exports = { appliesTo, listedLemmas };
