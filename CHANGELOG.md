# Changelog

## 2026-09-11: Privado / Billions review integration

Applied the verified documentation recommendations from `claude-code-review-privado-billions.md`, with the qualifications recorded in `privado-billions-review-response.md`. Existing security requirements, section identifiers, code examples and data schemas are preserved.

| Review items | Change and disposition |
|---|---|
| R01-R02 | Narrowed the contribution to BSV-native composition/conformance; added external prior art and a direct Privado/iden3 comparison; separated Billions services in the existing companion comparisons. |
| R03 | Corrected Layer C wording: credential-proof randomization does not remove stable same-RP `pid` continuity or identifying disclosures. Kept conditional issuer hiding as a `SHOULD`; pinned the competitor circuit observation. |
| R04 | Separated document authenticity, holder matching and duplicate control; scoped Billions' PoU policy and included the July 2026 non-biometric service marketing rather than relying only on its legacy announcement. |
| R05-R06 | Replaced broad decentralization/compliance claims with ledger, operator, verifier and external-acceptance boundaries. Existing normative device, CDD and legal safeguards were already specified and were not duplicated or weakened. |
| R07 | Added per-capability evidence labels, reconciled V3 beta documentation with the published setup release, and corrected Appendix E's future vector status. Library evidence does not establish full-profile conformance. |
| R08 | Added a proposed reuse decision record with component boundaries, alternatives and required version/license/setup/audit evidence. Production component selections remain deferred. |
| R09-R11 | Added the observable-input/lifecycle inventory, three detailed acceptance scenarios, regression requirements and matched-flow benchmark plan. Tests remain not executed; benchmarks remain not measured. |
| R12 | Acknowledged Billions' agent positioning; organizational and agent profiles remain deferred. |

The four papers' PDF/EPUB editions are regenerated from the revised sources. Exported links to engineering notes resolve to the repository, while Markdown retains local links. The added accented glyph was checked in both publication fonts. This pass adds no production implementation, test results, audit, certification or new legal validation.

## 2026-09-09: coordinated editorial revision

Reorganized the four papers for their respective audiences. Split long requirements into readable paragraphs and checklists, added a lifecycle walkthrough, and moved version-specific explanations here. Technical section identifiers, code examples, data schemas, and security requirements are retained. PDF running headers now abbreviate long titles, and table text is no longer fully justified. This editorial pass does not advance the implementation, audit, or certification status.

## September 2026: security revision

### whitepaper.md

**Status:** Draft v0.3 (working) · September 2026 security revision: remote chip freshness restricted to supported Active Authentication; isolated BRC-103 relationship identities; separate control and device secrets with private current-device authorization; replacement-bound pid handover; uniqueness scoped to active registrations with explicit reset limits; and implementable custody profiles. The delegated-CDD profile is revised in §10.10/C.6. These are specification changes, not claims of an implemented or audited production system. Exact suites, vectors and release gates remain in §21/§23.

### technical-whitepaper.md

**Status:** v0.3 · September 2026 security revision, aligned with the standards proposal: supported-AA remote freshness, isolated RP authentication identities, independent device authorization, exact-transition handover, active-registration uniqueness limits, online verified CDD packages, and declared custody boundaries. This is a proposed architecture, not an implemented or audited production profile.

## Proof-of-concept history

### zk-proofs-and-poc.md

**Changes since v0.2 (breaking):** removed the scope-bound nullifier `nym` from the presentation statement, because `nym = PRF(n, scope)` was recomputable by anyone who had read the passport chip, defeating the passport-reader protection the design claims (uniqueness now lives at the enrolment registry, §5, §10); moved the credential commitment `C` from public input to private witness behind a Merkle membership proof, because a public `C`, identical at every presentation, was itself a cross-scope correlation handle; retired domain tag `2` permanently and added `DS_TAG` (§9); promoted transcript-derived nonces (channel binding) from advice to MUST (§8.5, §11); added canonical-range checks on public signals with a negative KAT vector (§8.5, §9); added the proof-malleability prohibition (§11) and `dob` canonicalization rules (§2.1). The Spec's `n` derivation also changed (the SOD hash replaces the DG2 facial-image hash, Spec §8.4); the demo `n` value here is unaffected.

**Changes since v0.1:** added threat-model/properties table, performance estimates + measured KAT vectors, an end-to-end test script, a BSV anchoring note, and a quantum-readiness roadmap; strengthened the nonce-binding, range-check, and trusted-setup sections; corrected the permissive-stack guidance (Noir and gnark are not a turnkey prover/verifier pair, see §3, §7).

## Earlier specification corrections

- The BRC-103 handshake was described as Schnorr in earlier drafts. The published BRC-100 signing interface uses DER-encoded ECDSA; the profile follows that interface.
- The nullifier derivation replaced the DG2 facial-image hash with the SOD hash. The biometric-processing rationale remains in Spec §8.4 and §15.3.
- The EU format mapping was corrected to distinguish the binding VCDM 1.1/mdoc requirements from ARF/HAIP's SD-JWT VC profile and to require separately signed encodings rather than signature-preserving conversion (Spec §19.1).
- Earlier hardware assumptions were replaced by declared software, hardware-execution, and experimental threshold-proving profiles (Spec §8.11).
- The SD-JWT VC media type changed from `vc+sd-jwt` to `application/dc+sd-jwt` in the cited standard drafts (Spec C.2).
- The enrolment tag replaced the withdrawn `gnull` global-set nullifier. The prohibition on exposing chip-recomputable values remains in Spec §8.4 and C.4.

### PoC vector compatibility

(`C` and `pid` are unchanged from v0.2, since the commitment structure and pseudonym derivation did not move; the v0.2 `nym` vector is deleted with its statement line, and its tag is retired above.)
