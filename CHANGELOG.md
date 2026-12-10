# Changelog

## 2026-12-07: post-quantum scoped update

Prompted by an external post-quantum handoff that proposed replacing the whole credential suite. This update adopts the parts that hold up and records why the rest was not adopted. Most of the whitepaper's encryption paths named no algorithm, and §20.8 covered signatures and pseudonyms but not recorded ciphertext.

| Item | Change | Where |
|---|---|---|
| Key agreement | New §8.12: BSV-native public-key encryption paths use hybrid key agreement, their ECDH combined with ML-KEM-768 (FIPS 203), with 256-bit symmetric keys. It sets rules for the combiner inputs, per-relationship ML-KEM keys, authentication, downgrade and retention, and a declared classical transition until the construction is pinned. A path table covers BRC-2 keyrings, BRC-103 without TLS, device and proving-device channels, recovery, CDD shares and resolution ciphertext, TLS (`X25519MLKEM768`, RFC 10024), mdoc sessions and OpenID4VP response encryption. The secp256k1 combiner, a hybrid BRC-2 extension and the ML-KEM `keyAgreement` method type are open. CDD recipient keys and receipts now carry both keys. | §8.1, §8.9, §8.12, §10.10, §19.2, §21.2, B.2, C.6, G.7 |
| Residual limits | §20.8 now lists post-quantum exposure: recorded ciphertext and `pid` linkage (the two that use recorded data), BBS credential forgery and recovery of device secrets, DID takeover (the control keys sit in `did:bsv` locking scripts), forgeable passport and ECDSA issuer signatures, and forgery of relationship and transaction keys. | §20.8 |
| Successor suite | New G.8, a research track beside the BBS suite and not a release gate: hash-based `pid` with a 256-bit secret, one issuer-wide credential root, Merkle allowlists, transparent hash-based proofs, coordination with Mandala, and entry criteria. | G.7, G.8, §23 |
| DID control | New draft proposal for the `did:bsv` method owner: WOTS+ one-time and SLH-DSA locks with sighash binding through OP_PUSH_TX, `SIGHASH_ALL|ANYONECANPAY` signing so a double-spent fee input cannot burn a one-time key (`SINGLE` is rejected because it allows splicing), per-party SLH-DSA fallback keys, an interim hashed-key option, migration and open measurements. | docs/proposals/did-bsv-pq-control.md |

Not adopted from the handoff:
- replacing BBS outright, which would end the Mandala shared-suite profile;
- per-batch SLH-DSA roots shown in presentations, which narrow the anonymity set to a batch and link presentations;
- a 256-bit secret claimed for four M31 elements, which hold 124 bits;
- the claim of a CIR 2026/1731 transition window for ES256K, which the act does not contain;
- treating Tier-1 enrolment as post-quantum, although passport signatures stay classical;
- moving BRC-103 keys to ML-DSA "without breaking BRC-100", which would need a new BRC;
- unmeasured mobile proving figures.

The technical paper, summary and README carry matching text. §8.12 was tightened after the openspec sync: retention applies to parties that archive data, the downgrade rule binds only keys published under the pinned suite, a row covers holder data export, and the transition waits for the per-relationship key derivation as well as the combiner.

| Item | Change | Where |
|---|---|---|
| openspec sync | New OpenSpec change `add-pq-hybrid-key-agreement` carries the §8.12 requirements as spec deltas; the v2.6 baseline gains them on archive. | openspec/changes/add-pq-hybrid-key-agreement |
| openspec review | Whole-package review (Claude and Codex, refuted both ways) found 11 P1s in the baseline and change folder, plus two more in the re-review; all fixed and listed as Round 16 in openspec/REVIEW-INTEGRATION.md. Among them: a verifier-chosen reference date that leaked the birth date, an RP handshake key not bound to its DID, handover replay accepted, Phase-0 key rotation refused, and invented encodings now marked OPEN. | openspec/specs, openspec/README.md |

This pass adds no implementation, vectors or measurements.

## 2026-11-15: BLS12-381/BBS suite alignment with Mandala

Moved the privacy layer onto the cryptographic suite of the Mandala stablecoin's Phase 2 credential layer, so one wallet can hold identity and Mandala credentials under the same primitives. The new normative Appendix G holds the suite, the credential type table, the relations and the open items; §§8-13 keep their capabilities and point to it. The relations are stated; most constructions remain open release gates.

| Item | Change | Where |
|---|---|---|
| Suite | BN254, Groth16/Circom, Poseidon and Merkle trees replaced by BBS with blind issuance on BLS12-381, Sigma proofs with Fiat-Shamir, pairing allowlist accumulators and hash-to-curve over SHA-256. Mandala's pins (ciphersuite identifier, DST shape, tagged hashing, scalar rules) are restated inline. | §8.1, §13, App. G.1 |
| Credential layout | The single Poseidon commitment `C` becomes a BBS message vector. A type table owned by this profile covers the Tier-1, Tier-2/3, CDD, device and receipt credentials, plus Mandala's L=3 `(id, s, serial)` as the `mandala-member` type. Each type has its own issuer key and a header binding type and L. | §11, C.1, C.4, G.2 |
| Mandala relation | The profiles share the suite, not credentials or secrets. Mandala's transcript draft rejects any L other than 3, so the bridge is issuance: the Mandala issuer takes an identity presentation as a relying party and binds it into its blind issuance. A Mandala `s` must differ from the identity `s`. Mandala's provisional generator DSTs differ from the G.2 row until Mandala adopts it. | G.2, G.3, G.4 (Mandala bridge) |
| Issuance-linking | New relation G.R2. Upgrades, CDD attestations, registry replacement, eviction installs and EUDI re-issuance must prove that the new blind commitment carries the values a current credential holds; `s`-migration and DID re-binding each change exactly one of them. Device credentials take their holder binding from the DID-state updater instead. This replaces the single shared commitment that previously guaranteed it. Only the registry credential carries uniqueness; a higher tier adds an issuer credential linked to it rather than replacing it. | §10.3(f), §11.3, §12, F.3, G.2, G.R2 |
| Pseudonym | `pid` moves from Poseidon to `s·H2C(scope)` in G1. Unlike the CFRG per-verifier draft, no signer entropy is added, so `pid` stays stable across issuers. Secrets must be uniform in `[1, r)`. | C.4, G.R3, G.3 |
| Devices | Each device holds a secp256k1 key (BRC-100/103) and a BLS12-381 G1 authorization key, both listed in the DID Document. The DID-state updater issues a BBS device credential whose serial sits in a device allowlist. This replaces the hidden in-proof ECDSA signature and the device-root leaf. The device secret is a proof witness, so it sits in application memory. | §8.7, §8.11, §10.3(g), §10.6, B.2, G.R6 |
| Status | Holder-presented proofs use allowlist membership with an added wall-clock bound on state age, which Mandala's offline predicate does not provide. Verifier-driven checks, including CDD monitoring, keep the C.3 status lists. Trapdoor and signing keys need threshold custody, and the state fold is the source of truth. | §10.6, §13.5, C.3, F.5, G.R5, G.5, G.6 |
| Enrolment | The passport proof stays a SNARK. It becomes commit-and-prove over the BLS12-381 scalar field, linked to the blind-BBS commitment the registry signs. The registry receives the proof, commitment and tag, never passport data. Tier 1 is registry-signed without proofing. | §11.3, §12, F.2, G.R8 |
| EUDI | §19.4 no longer claims a ZK layer over ARF-issued SD-JWT/mdoc, which this suite cannot prove. The path is re-issuance into a BBS credential. TS4's pairing-curve hardware objection now applies to this profile. | §19.4, §23 |
| Limits | Issuer hiding has no adopted construction, so presentations reveal their issuer. BLS12-381 is not post-quantum: a discrete-log break recovers `s` from stored `pid`s ("harvest now, link later"), the same exposure as Mandala C-5. | §13.4, §20.8 |
| Proof of concept | Deleted `zk-proofs-and-poc.md` and its PDF/EPUB, which demonstrated the withdrawn Groth16 track. Its tag registry moved to C.4 as retired tags; its witness-retrieval rules moved to F.7. The history entries below are kept. | C.4, F.7, tools |

Aligned to the Mandala working copy at commit `f04ee96` with 75 uncommitted paths. SHA-256 of the files read:
- `technical-companion.md`: `398095642e0407a43c72d0da8ea607c960c6fa4d9e36f212e4e04021ab9c1a28`
- `proofs/SPEC.md`: `f273dd374076301db0180293dbab521179fde6b966cea7c2bdb5b6779e1ee743`
- `proofs/SPEC-DRAFT-transcript.md`: `ef3332caaee88566c3d3a121a13c19f6502555478802a38da088c7993529b8f8`

Open items are listed in G.7. The technical paper, summary, README, reuse decision record and evidence plan carry the matching changes; Figure 3's on-chain labels now name accumulator states instead of nullifier sets. This pass adds no implementation, test vectors, benchmarks or audit.

## 2026-11-02: EUDI regulatory refresh

Brought the EU-side facts and the eIDAS profile in line with the July 2026 implementing acts and ARF v3.0.0, after checking the claims of an October 2026 market memo on EUDI relying-party orchestration against primary sources (EUR-Lex texts of Regulation 2024/1183, CIR 2026/1730 and CIR 2026/1731; ARF v3.0.0 release and Annex 2).

| Item | Change | Source |
|---|---|---|
| Format baseline | §§16.2, 17.4, 19.1 rewritten: CIR 2026/1731 makes SD-JWT VC and ISO/IEC mdoc (ETSI TS 119 472-1) the binding PID/EAA encodings; W3C VCDM is no longer binding. The VCDM 2.0→1.1 issuance profile changes from MUST to MAY (§19.1); its §21.2 test vector becomes conditional. | CIR 2026/1731 |
| Presentation | §19.2: OpenID4VP under HAIP and the ISO/IEC mdoc profile (18013-7 Annex C) are binding via ETSI TS 119 472-2. "MUST use" HAIP becomes "MUST support", with a SHOULD for the mdoc profile (replacing §19.1's old 18013-7 SHOULD) and a SHOULD for web verifiers to support both over the W3C Digital Credentials API. Wallets authenticate RP access certificates themselves. §21.3 and §23 Phase 2 follow. | CIR 2026/1731 |
| RP registration | §16.1: registration in the Member State of establishment under CIR 2025/848 (from 24 Dec 2026); automatic registration certificates under CIR 2026/1730. New intermediary role, which registers as an RP and is subject to the Art. 5b(10) storage ban. §16.2 now points to the binding acts instead of the ARF/HAIP profile. §17.4 QEAA formats become SD-JWT VC or mdoc. | Reg. 2024/1183 Art. 5b; CIR 2026/1730 |
| CDD custody | §10.10: a custodian MUST NOT act as an Art. 5b(10) intermediary in the same flow, including in the outsourcing variant. | Reg. 2024/1183 Art. 5b(10) |
| Timeline | §2, §23: private acceptance from 24 Dec 2027, on user request, micro and small enterprises exempt; AMLR from 10 Jul 2027 (§§5.3, 10.9). | Art. 5f(2); AMLR |
| ARF and certification | §2: ARF v3.0.0 (23 Jul 2026), ENISA draft scheme v0.4.614; removed the unsourced "fewer than a third" readiness claim. §19.3 adds Lists of Trusted Entities; §19.2 cites the conformance framework. | ARF v3.0.0; ENISA |
| ZKP sources | §19.4 and the technical paper attributed the ETSI TR 119 476 citation and the scheme list to Annex 2; they come from the ARF's Topic G discussion paper. Annex 2 holds the requirements (Topics 53 and 11). | ARF v3.0.0 Topic G, Annex 2 |
| Age verification | §15.8 cites Recommendation (EU) 2026/1035 (by 31 Dec 2026). | Rec. 2026/1035 |
| Market | New §22.5 on EUDI relying-party services (Signicat, IDnow, eID Easy, walt.id, sproof). Ver.iD dropped: its claimed offering could not be verified. | Vendor pages, trade press |

Not adopted from the memo: per-state registration (eIDAS Art. 5b(1) has registration in the state of establishment), threat ratings, pricing and revenue strategy (out of scope per §3). technical-whitepaper.md and summary.md carry the matching timeline, ARF and format changes. This pass adds no implementation, conformance result or legal validation.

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
