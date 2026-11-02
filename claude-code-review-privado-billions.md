# White Paper Review: Privado ID / Billions

## Review brief for Claude Code

**Review date:** 11 September 2026  
**Reviewed document:** `whitepaper(20260910-144550).md`  
**Document status:** Draft v0.3, September 2026  
**Audience:** Claude Code, acting as the document owner/editor  
**Scope:** Convert the preceding Privado ID / Billions comparison into actionable documentation, design-decision, and validation tasks. This is not a new security audit, legal opinion, or implementation assessment.

**Source fingerprint (SHA-256):**

```text
b7479fc8e3ff86f678c206e808942fcdf288de5e596d7e04e022ef04d7ff2c15
```

Only the attached white paper was reviewed as a project artifact. Its references to companion documents, source code, and an educational proof of concept are not evidence that those artifacts were inspected or their behavior tested. Primary external documentation was checked for the comparison; references and their limitations appear at the end. The original white paper has not been modified.

## 1. Executive recommendation

**Revise the positioning and comparison before adding more architecture.** The proposal has a credible purpose, but the headline combination of verifiable credentials, zero-knowledge attribute proofs, private identifiers, and credential-status checking substantially overlaps with Privado/iden3. Those capabilities should be acknowledged as established building blocks, not presented as the principal novelty. Privado documents the issuer-holder-verifier model and both off-chain and on-chain verification.[^p1]

The stronger contribution is a **BSV-native composition and conformance profile**: isolated BRC wallet contexts, authenticated RP scopes, explicit device and recovery semantics, document-based enrolment with carefully bounded uniqueness, and an optional delegated customer-due-diligence custody arrangement. These are specified targets, not demonstrated advantages of a production implementation. The white paper itself preserves that distinction in Sections 21 and 23.[^wp]

Recommended positioning:

> A BSV-native identity standard that combines established private-credential techniques with mandatory relationship isolation, explicit device and recovery semantics, and a defined path to regulated credential use.

This review does **not** recommend replacing BSV, introducing biometric deduplication, changing pseudonym derivation, or adopting the whole Privado stack without an architectural decision. It recommends making the contribution precise and evaluating reuse before implementing overlapping infrastructure.

## 2. Instructions for the editing pass

Follow the repository's own instructions first. Locate the current document by title and section headings; the uploaded filename may not be its repository filename. When the local revision differs, map each finding to the corresponding section and record differences rather than overwriting newer work.

Preserve the existing section numbering and the distinction between normative requirements and informative discussion. Add subsections where needed. Preserve the meanings of Tier, Layer, Stage, and Phase. Do not turn a `SHOULD` into a `MUST`, or change a cryptographic statement, while describing an editorial cleanup.

Apply the **P0 documentation changes** below. For **P1 engineering work**, produce decision records and an evidence backlog unless separately authorized to implement. Keep **P2 scope items** deferred. Companion documents should be updated only after inspecting the actual repository files; do not claim this review covered them.

The following constraints are not negotiable within this editing pass:

- Keep `s` secret and independent of document-derived `n`; keep all `n`-derived values out of presentations and the deterministic enrolment tag off-chain.
- Keep the root DID hidden, authenticate RP scopes, and require hidden current-device authorization in the full Section 10 proof. Knowledge of `s` alone is insufficient.
- Preserve document-level uniqueness, reset and freshness limits, and the accountable-controller baseline. Anchoring is not proof of truthful admission or complete current state.
- Preserve the CDD custodian's observation and collusion limits, the software-custody boundary, and all implementation, audit, interoperability, and external-approval gates.

These requirements already appear across Sections 8, 10, 12, 19-23 and Appendices C/F. Improve their consistency and prominence rather than weakening them to simplify the comparison.[^wp]

## 3. Prioritized change list

Priorities indicate editing and decision order, not vulnerability severity.

| ID | Priority | Change | Primary locations |
|---|---|---|---|
| R01 | P0 | Narrow the contribution and novelty claim | Sections 1, 2, 5, 6, 22, 24 |
| R02 | P0 | Add a direct comparison that separates framework from service | Section 22; optional Section 5.5 |
| R03 | P0 | Compare exact privacy properties and correct scope wording | Sections 8.2, 10, 13, 14, 20.2, 22 |
| R04 | P0 | Separate document uniqueness, holder binding, and person deduplication | Sections 10.7, 12, 15.2, 22 |
| R05 | P0 | Separate ledger anchoring, proof verification, and operator trust | Sections 2, 7.6, 13.7, 19.6, 22; Appendix F.5 |
| R06 | P0 | Position CDD and eIDAS without compliance overclaims | Sections 10.9-10.10, 16-19, 22; Appendix C.6 |
| R07 | P0 | Make implementation and evidence status consistent | Sections 13.8, 21-24; Appendix E |
| R08 | P1 | Record a reuse-versus-build decision | Sections 5, 13, 21; engineering decision record |
| R09 | P1 | Specify observable outputs and lifecycle evidence | Sections 8, 10, 14, 20-21; Appendix C |
| R10 | P1 | Add three end-to-end acceptance scenarios | Section 21; implementation test plan |
| R11 | P1 | Benchmark matched guarantees, not just chain fees | Sections 13.8, 21-23 |
| R12 | P2 | Acknowledge agent scope without expanding the current standard | Sections 3, 22, 23 |

## 4. Findings and requested changes

### R01 - Replace the broad feature-combination claim

**Finding.** Section 1 already says the proposal binds existing primitives rather than inventing new ones. Section 22 is less disciplined: its opening combination claim and abbreviated table can imply an architectural novelty and trust advantage that the detailed limitations do not establish. In particular, "decentralised on-chain trust" is an imprecise description of Appendix F.5's accountable-controller baseline.[^wp]

**Requested change.** Make the introduction, comparison, and conclusion use the same claim: this is a BSV-native composition with defined assurance, privacy, lifecycle, and governance requirements. Add a short external-prior-art paragraph after the existing BSV building blocks. Explain which problems Privado/iden3 already addresses and which integration requirements this proposal adds. Avoid sweeping statements that other identity systems cannot provide KYC or private credentials.

**Suggested replacement for Section 22's opening:**

> This proposal combines established private-credential techniques with BSV-native control, authentication and anchoring. Its contribution is the specified integration of relationship-isolated presentation, tiered document and issuer assurance, current-device authorization, recovery and migration, and optional delegated CDD custody. Comparable credential frameworks already support zero-knowledge queries and private identity profiles. The relevant comparison is therefore the guarantees required by each profile, the trust assumptions behind them, and the implementation evidence available. The full private profile remains conditional on the Phase-1 release gate.

**Acceptance.** A reader of Sections 1, 22 and 24 alone can identify the proposed contribution without concluding that ZK credentials, private profiles, or independent credential verification were invented here. Existing caveats are retained, not relegated to an appendix.

### R02 - Compare Privado/iden3 separately from Billions services

**Finding.** Section 22 omits this close comparator. Privado's documentation describes a toolkit built on iden3; Billions' launch announcement describes a broader network built around that infrastructure. These are different comparison levels.[^p1][^b2]

**Requested change.** Add separate treatment of:

1. **Privado ID / iden3:** credential model, profiles, circuits, status, verifiers, tooling, and configurable policies.
2. **Billions services:** the particular credential, onboarding process, providers, biometric processing, and operating policy being compared.

Do not transfer a property of one Billions service to every Privado deployment. Likewise, do not assume that a capability in an SDK is enabled or privacy-preserving in every branded application. Use the scoped replacement matrix in Section 5 of this report.

**Acceptance.** Each comparison row names a protocol capability, documented configuration, or specific service. Avoid undifferentiated "yes/no" cells where support, defaults, and production evidence differ. Date external observations and cite their sources.

### R03 - Define the privacy advantage as a required profile, not a monopoly on privacy

**Finding.** Privado's wallet API documentation describes a reusable general profile and optional private profiles. Its identity-wallet SDK also documents generating profiles for particular verifiers. Therefore, neither "Privado always exposes a global DID" nor "private per-verifier identities are unique to this proposal" is supported.[^p2][^p3]

**Requested change.** Emphasize what the full Section 10 profile requires: authenticated scope derivation, hidden root/device identifiers, isolated BRC contexts, and protection across the complete transcript. Distinguish a normative requirement from a tested implementation advantage. Qualify the general-profile observation as applying to the documented wallet API, not necessarily every current Billions wallet.

Resolve a specific wording inconsistency: Section 13.2 Layer C describes presentations as uncorrelated even to the same verifier, while Sections 10.4 and 13.8 intentionally retain a stable per-RP `pid`. Replace the absolute claim with wording such as:

> The credential proof can avoid exposing reusable credential material. The complete Section 10 presentation nevertheless includes a stable per-RP pseudonym and is therefore intentionally linkable within that RP while `s` is unchanged. Cross-RP unlinkability applies across distinct authenticated scopes, subject to the stated disclosure and metadata limits.

Keep issuer-set privacy separate. The inspected `credentialAtomicQueryV3.circom` entry point includes public `issuerID`, whereas Sections 10.5 and 13.4 of the paper describe conditional issuer-set hiding. This is a specific potential distinction, not proof that every Privado configuration reveals the holder or cannot be extended. The paper uses `SHOULD`; do not upgrade it to a universal guarantee.[^p6]

Also acknowledge iden3's Reverse Hash Service as prior art for obtaining status-proof data from published tree structures. Its existence does not settle retrieval-metadata privacy, but issuer-independent status checking is not unique to the paper.[^p7]

**Acceptance.** The comparison separates cross-RP unlinkability, within-RP continuity, issuer visibility, status access, transport identifiers, and network metadata. No privacy claim extends to a shared authenticated RP identity, identifying disclosures, or CDD custodian collusion. Do not silently replace the stable `pid` with a one-time identifier.

### R04 - Make the uniqueness comparison precise and current

**Finding.** The paper already limits Tier 1 to document authenticity and qualified per-document active registration. Tier 2/3 proofing adds accountable holder-to-document binding, not automatically cross-document or cross-provider person uniqueness. Its summary comparison should be equally precise.[^wp]

Billions' published privacy policy, version 2.1.0 dated 28 April 2026, describes its PoU service as using liveness and 1:N facial-template comparison, with idOS processing and retaining encrypted templates for the credential-validity period, up to five years. This is a service-policy statement, not an independently verified performance guarantee. Its separate 28 February 2025 announcement describes a non-biometric approach and is now marked as legacy content.[^b1][^b2]

**Requested change.** Compare what establishes uniqueness, not merely the presence of a nullifier. Explain the distinction between a cryptographic repeated-use identifier, registry-enforced document deduplication, and a provider's person-deduplication process. Record coverage, domain, renewals, deletion, replacement, and reset limitations.

Do not describe Billions as categorically non-biometric, or imply that all Privado credentials require biometric enrolment. Do not market Tier 1 as equivalent to person-level deduplication. Do not introduce a biometric gallery into this design to make a comparison-table cell match.

**Acceptance.** The revised text answers three independent questions: what data is authentic; whether the presenter was accountably matched to the document; and what prevents duplicate enrolments within which domain. It preserves fresh-secret resets, multiple-document limitations, and the absence of permanent ban continuity.

### R05 - Separate the chain's roles and the trust boundaries

**Finding.** Section 13.7 explicitly verifies presentations off-chain. Sections 7.6 and F.5 separately limit what SPV and anchored checkpoints prove. Section 22's trust and scale rows compress these distinctions too aggressively.[^wp]

Privado documents both off-chain credential verification and on-chain verifier circuits, together with authorized identity-state transitions. This is not the same architecture as merely anchoring evidence for an off-chain relying party.[^p4]

**Requested change.** Distinguish ledger history, discovery of current state, publication of private-status roots, credential-proof verification, and enforcement of an application's acceptance decision. Describe BSV compatibility as an integration benefit for BSV applications, not automatic cryptographic superiority.

If discussing identity-gated assets, identify the component that turns an off-chain verification result into enforceable transaction authorization. Record the required transaction/action binding, freshness, replay policy, and any additional authority. Do not invent this mechanism in an informative comparison or imply that the full proof already executes in Bitcoin Script.

Replace "decentralised on-chain trust" with "publicly anchored state with declared controller, updater, availability and audit assumptions," or equivalent precise wording. Retain the possibility of a separately specified BFT deployment without presenting it as the baseline.

**Acceptance.** The summary distinguishes authorized state publication from truthful identity attestation and complete admission enforcement. No reader should infer that SPV alone proves latest-state completeness, or that a checkpoint proves the correctness of hidden registrations.

### R06 - Focus regulated differentiation on the actual CDD arrangement

**Finding.** The most specific regulated contribution is Section 10.10 and Appendix C.6: relationship-specific record anchors, grants, provisioning receipts, independent snapshots/shares, monitoring, and continuity. It is not simply the ability to hold a credential containing verified attributes.[^wp]

The reviewed external sources establish credential infrastructure and European integration ambitions. The Telefonica Tech announcement discusses eIDAS-related work and proofs of concept; it does not establish blanket certification, qualified status, or a protocol equivalent to the paper's exact custody arrangement.[^b3]

**Requested change.** Describe the delegated-CDD workflow as an explicit optional operating profile. Use "an equivalent complete public specification was not identified in the sources reviewed," rather than "Privado cannot do this." State that the custodian and escrow observe provisioning, that full identity disclosure defeats the relevant identity-unlinkability claim, and that the company retains the responsibilities described in the paper.

For eIDAS, separate format/protocol interoperability, trust acceptance, qualified issuance, and national-scheme certification. Keep the existing external gates. An interoperability profile is a target; provider announcements are evidence of activity, not proof of conformity. This editing pass must not silently revise the legal analysis or claim that it has been independently validated.

**Acceptance.** The comparison does not imply predicate-only AML onboarding, universally unlinkable CDD, custodian invisibility, automatic legal acceptance, or currently achieved qualified status. The distinctive claim is the specified operating model and BSV integration.

### R07 - Use one evidence vocabulary throughout

**Finding.** Sections 21, 23 and 24 correctly identify outstanding implementation and audit work. Some Section 22 cells still say "yes" where the intended capability is specified but not delivered. This creates a stronger headline claim than the roadmap supports.[^wp]

Privado has published software setup and SDK documentation. That supports an implementation-head-start assessment, not a blanket assurance of security or production suitability.[^p3][^p8] The reviewed V3 page still labels its circuit profile beta and includes a trusted-setup warning. Treat that as a warning attached to the documented version, not proof that all current releases have the same status.[^p5]

**Requested change.** Use the following labels consistently:

| Label | Required evidence |
|---|---|
| Specified | The document defines the requirement; no implementation is implied. |
| Implemented | Identifiable code/version implements the statement. |
| Tested | Reproducible results cover the named configuration and cases. |
| Independently reviewed | A report identifies the precise code/protocol scope and revision. |
| Externally accepted | Applicable provider agreements, certification, or supervisory acceptance exist. |
| Experimental / deferred | Outside production claims; prerequisites are explicitly stated. |

For each comparative capability, record the exact circuit or profile, software version, public outputs, setup/key provenance, review coverage, and observation date when known. Mark missing evidence as unknown rather than inferring it from a project name.

**Acceptance.** A demonstration of a primitive cannot satisfy the complete Section 10 release gate. Phase 0 cannot be described as unlinkable production identity. No publication, benchmark, audit, or certification is attributed to the project without an identifiable artifact.

### R08 - Produce a reuse-versus-build decision record

**Finding.** The paper's reuse principle mainly addresses BSV primitives. The overlap with an existing credential stack warrants an explicit decision about external reuse. This is an engineering recommendation, not a finding that iden3 is compatible with the proposed proof statement.

**Requested change.** Create an architectural decision record comparing selective reuse, a bridged integration, and a new implementation. Inspect licenses and the actual selected revisions before making recommendations. Assess at least these boundaries:

| Candidate area | Evaluation required |
|---|---|
| Credential/schema handling | Canonicalization, claim encoding, commitment bindings, and multi-format issuance requirements. |
| Merkle and status tooling | Tree parameters, hash encodings, witness retrieval, current-root authentication, and privacy. |
| Credential-query circuits | Exact attestation relation, public outputs, scope binding, and unsupported parts of Section 10.3. |
| Identity/authentication | iden3 identity assumptions versus `did:bsv`, BRC contexts, control separation, and device authorization. |
| Chain adapters | Existing state-contract assumptions versus BSV resolution, anchoring, and accountable updates. |
| Passport enrolment | Coverage of passive authentication, supported AA, document PKI policy, and registry transitions. |
| Lifecycle/CDD | Receipt-bound handover and countersigned relationship custody; no automatic equivalence assumed. |

For each area, choose **reuse unchanged**, **adapt**, **reuse lower-level primitives only**, **implement separately**, or **defer**, with reasons. Changing a circuit can invalidate the applicability of an upstream audit or setup; a new chain adapter can alter state and availability assumptions. Preserve the project's normative requirements unless a separate decision explicitly changes them.

**Acceptance.** The decision explains why each new component is necessary. It does not claim that changing the DID prefix ports an identity system, that one issuer signature transfers between formats, or that upstream assurance automatically covers modifications.

### R09 - Turn lifecycle and privacy requirements into an observable contract

**Finding.** Sections 8 and 10 give unusually explicit semantics for compromise, independent devices, current authorization, and handover. The contribution becomes assessable only when reviewers can identify exactly what each participant sees and which relation is enforced.[^wp]

**Requested change.** Add a compact public/private-input inventory and lifecycle matrix, referenced by Section 21 rather than duplicating the proof throughout the paper. Cover presentation, status refresh, enrolment, replacement, handover, and delegated CDD. Include authentication headers, certificate failures, logs, and recovery/provider interactions, not just circuit signals.

For device removal, state that future acceptance is bounded by the declared freshness policy. Retained `s` still allows correlation. For `s` migration, retain the exact old/new receipt binding and explicit RP handover. An eviction winner without the old secret does not automatically inherit accounts. Label controller compromise separately from device-only compromise.

For competitor comparison, require inspection of the selected circuit's full outputs and its enclosing authentication protocol. A public profile identifier, issuer identifier, optional link identifier, or session nullifier must be assessed according to its lifetime and scope; do not assume a signal is globally identifying merely because it is public.

**Acceptance.** Every claimed privacy or lifecycle property maps to a defined relation, an observation boundary, a failure case, and a test/evidence artifact. No empirical transcript check is presented as a mathematical proof of unlinkability.

### R10 - Add end-to-end acceptance scenarios

**Requested change.** Add the three scenarios in Section 6 below to the reference implementation and test plan. They operationalize existing requirements rather than substitute for the rest of Section 21.

**Acceptance.** Each scenario identifies fixtures, positive/negative cases, allowed observations, freshness assumptions, and the resulting evidence. Mark every result **not executed** until an implementation run produces it. The current review does not supply passing test results.

### R11 - Benchmark equivalent assurance, not anchoring in isolation

**Requested change.** Extend Section 13.8's benchmarking plan to include a matched Privado configuration where feasible. Separate enrolment, recurring presentation, status refresh, recovery, and CDD provisioning. Pin hardware, software/circuit revisions, security settings, proof statements, data sizes, and network/state assumptions.

Measure latency distributions, peak memory, proof/public-input sizes, verification cost, witness traffic, state-publication/finality delays, failure rates, passport algorithm coverage, and total operating cost. Distinguish cold and warm runs. Record whether proving is local and what a remote service can observe.

An age predicate without the paper's device-status and registry requirements is a useful component baseline, not an equivalent full-profile benchmark. A difference in requirements should be reported rather than hidden behind a faster result. No cost or throughput winner can be inferred from the current white paper, which explicitly leaves measurements outstanding.[^wp]

**Acceptance.** Publish reproducible configurations and mark unmatched properties as **not comparable**. Leave unmeasured cells as **not measured**, never zero. Keep chain fees distinct from full service cost and proving performance.

### R12 - Keep agent identity and organizational scope controlled

**Finding.** Billions' published positioning explicitly includes humans and AI. The paper defers organizational identity and specifies only particular delegation relationships in this revision.[^b2][^wp]

**Requested change.** Acknowledge the scope difference in one informative paragraph. Preserve the existing deferral. Do not add agent authorization, organizational credentials, or legal powers merely to match a broader product catalogue.

**Acceptance.** Any proposed agent or organizational profile becomes separate future work with its own delegation, revocation, human-authorization, and governance requirements. The comparison does not characterize a narrower deliberate scope as a cryptographic defect.

## 5. Suggested direct-comparison subsection for Section 22

The following is proposed informative text. Integrate it with the existing comparison rather than silently replacing unrelated analysis. Keep the qualifications adjacent to the table.

### Privado ID / iden3 and Billions

Privado ID, built on iden3, is a close architectural comparator because it provides private credential issuance and verification infrastructure. Billions adds particular network and verification services. This comparison distinguishes the toolkit from those service policies and compares documented capabilities with the requirements of this proposed BSV profile.[^p1][^b2]

| Dimension | This proposed BSV profile | Privado ID / iden3; Billions where stated |
|---|---|---|
| Credential queries | Credential-backed predicates within the full Section 10 statement; implementation gated. | Documented credential-query circuits and tooling.[^p4] |
| Relationship privacy | Authenticated RP scopes and isolated BRC contexts required by the full private profile. | Private profiles supported; the documented wallet API also offers a reusable general profile.[^p2] |
| Same-RP continuity | Stable `pid` while `s` is unchanged; not anonymous across repeated visits to that RP. | Profile and optional nullifier behavior depend on the selected configuration.[^p3][^p5] |
| Issuer visibility | Conditional issuer-set hiding is specified as a `SHOULD`. | The inspected V3 entry point exposes `issuerID`; this is a circuit-specific observation.[^p6] |
| Status infrastructure | Private current credential and DID/device status is required; updater and freshness assumptions remain. | RHS and credential-status tooling are documented; deployment privacy still requires analysis.[^p7] |
| Uniqueness | Tier 1: one active registration per document in a declared domain, with explicit lifecycle limits. | Cryptographic scoped repeat-use mechanisms; Billions PoU additionally describes biometric person deduplication.[^p5][^b1] |
| Proof verification | Off-chain RP verification; BSV anchors identity/status evidence. | Both off-chain and on-chain verification paths are documented.[^p1] |
| Recovery and devices | Explicit control/device separation and receipt-bound migration requirements. | Identity/profile tooling exists; equivalence to these exact semantics was not established by this review.[^p3] |
| Delegated CDD | Optional, specified relationship custody and recoverable-record workflow. | General credential infrastructure exists; an equivalent complete workflow was not identified in the reviewed sources. |
| eIDAS route | Staged interoperability and qualified/national-scheme targets, with external gates. | Public European integration initiatives; no blanket certification conclusion follows.[^b3] |
| Evidence stage | Draft profile; composed implementation, tests and independent audit remain required. | Published software/tooling; exact release, setup and review scope must be checked.[^p5][^p8] |

**Interpretation.** The proposal does not establish general superiority over Privado. Its intended contribution is a BSV-native conformance profile with specific lifecycle and regulated-custody requirements. Existing software gives Privado an implementation head start; the project's proposed advantages require implementation and evidence. Billions' service policies must not be generalized to every deployment of the underlying framework. White-paper entries above refer to Sections 7-14, 19, 21 and 23.[^wp]

## 6. Required acceptance scenarios

These are test specifications, not test results. All are **not executed** in this review.

### T1 - Private age predicate across distinct relying parties

**Purpose:** Demonstrate the intended observable privacy boundary, while preserving deliberate same-RP continuity.

**Setup:** Use synthetic credentials, a declared assurance tier, a pinned proof suite, authenticated RPs A/B, accepted current roots, and a legitimate presenting device. A Tier-1 fixture proves the document's attribute; it must not be described as establishing the presenter's rightful identity or satisfying a legal age-assurance regime.

**Positive cases:** Present to A twice and B once. A receives the same `pid`; B receives a different one. Required predicates and assurance metadata verify. Authenticate each relationship with its isolated key context.

**Negative and observation cases:** Attempt caller-supplied scope substitution, wrong RP identity, replay, substituted relationship keys, and root-linked certificate requests. Pool successful, denied, and error transcripts. Check for leaked root DIDs, device keys, commitments, document tags, parent keys, or other forbidden stable handles. Record shared public policies/roots and network metadata rather than claiming they are absent.

**Evidence:** Versioned synthetic fixtures, output inventory, annotated transcripts, verifier results, and an explicit statement that these checks support but do not prove cryptographic unlinkability.

### T2 - Revoke a device that retains the presentation secret

**Purpose:** Demonstrate the distinction between possession of `s` and current presentation authority.

**Setup:** Authorize two devices for one holder, with independent authorization keys and derivation seeds. Give the simulated compromised device its legitimate `s`, credentials, keys, and old witnesses, but no control/recovery authority.

**Positive cases:** Remove that device through an authorized DID update and publish current state. The unaffected device continues using the same account pseudonym with valid authorization.

**Negative cases:** After the declared acceptance window, reject the removed device using old roots or fresh challenges. Reject `s` alone, device self-authorization, unauthorized registry replacement, and handover without the required control/receipt conditions. Test the specified window boundary; do not claim immediate rejection where the policy allows stale-root acceptance.

**Evidence:** State/root timeline, configured freshness rule, retained-secret attack fixtures, and verifier decisions. Explicitly record that the attacker can still derive pseudonyms from `s`; revocation does not erase correlation knowledge.

### T3 - CDD onboarding with integrity and continuity checks

**Purpose:** Demonstrate the complete optional custody workflow rather than a predicate-only substitute.

**Setup:** Use a synthetic versioned identity record, two company relationships, an accredited-role test fixture, a custodian, and escrow. Provision independently salted anchors, locators, grant keys, encrypted snapshots, and shares.

**Positive cases:** Verify the holder/device proof and all signed package bindings. Demonstrate company-plus-escrow recovery of the exact snapshot in the authorized processing boundary before acceptance, without unnecessarily disclosing plaintext to the company. Confirm the recovered record opens the correct anchor.

**Negative cases:** Reject substituted versions/anchors/recipient keys, mismatched or missing signatures, replayed receipts, unavailable recovery material, and shared relationship artifacts. Exercise voluntary-versus-compelled retrieval policy with simulated authorized triggers. A revoked voluntary grant must not be represented as overriding the paper's statutory-access policy. Keep confidential regulatory test events out of holder-visible logs.

**Evidence:** Synthetic packages, signature/binding checks, recovery record, trigger/status results, and a visibility statement. State that the custodian and escrow observe provisioning and that two share holders can collude; this test does not prove provider honesty or legal acceptance.

**Additional regression requirement:** Preserve Section 21's existing handover, AA, concurrency, failure-recovery, and malformed-input tests. In particular, a valid unrelated credential and a same-tag commitment without the exact authorized transition must fail handover. The three scenarios above do not replace those tests.[^wp]

## 7. Deliverables and completion criteria

### Documentation deliverable

Produce a focused patch covering R01-R07, with the comparison subsection, source dates, and consistent status labels. Include a short change log keyed to review IDs. Identify any finding already satisfied by the current repository version rather than duplicating text. Keep the paper readable: consolidate recurring caveats and use precise cross-references.

### Engineering-decision deliverable

Produce the reuse decision record and a test/benchmark backlog for R08-R11. Name required artifacts and unresolved choices; do not report fictional implementation results. Record R12 as deferred scope. Recommended order: establish observable requirements, evaluate reuse, implement the chosen profile, run negative cases, benchmark the complete flows, and commission review of the pinned implementation.

### Final editor checklist

- [ ] Section 22 includes Privado/iden3 and separately scoped Billions observations.
- [ ] The contribution is BSV-native composition and conformance, not invention of private credentials.
- [ ] Privacy wording distinguishes cross-RP unlinkability from stable within-RP identity.
- [ ] Uniqueness, holder binding, reset behavior, and biometric service policies are not conflated.
- [ ] Ledger, updater, registry, proof-verifier, and application-enforcement roles remain distinct.
- [ ] CDD observation limits and eIDAS/legal gates remain explicit.
- [ ] Requirements, implemented capabilities, tests, audits, and external acceptance are not interchangeable labels.
- [ ] Every empirical competitor claim is scoped and sourced; missing evidence is stated as missing.
- [ ] Architecture changes are decision items, not silently implemented as prose edits.
- [ ] Tests and benchmarks are marked unexecuted until evidence exists.

## 8. Source register and evidence limits

External pages below were checked on **11 September 2026**. They support the narrow observations attributed to them, not an independent audit of either implementation. Documentation can lag releases. Before publication of a durable technical comparison, pin repository commits, circuit artifacts, proving/verifying keys, and deployed configurations where relevant.

No external legal analysis was performed for this report. References to CDD, certification and statutory retrieval describe the white paper's own proposed boundaries. Do not convert them into fresh legal conclusions.

[^wp]: **Project source.** `whitepaper(20260910-144550).md`, Draft v0.3, September 2026; SHA-256 recorded above. Principal evidence: Sections 1, 3-4, 7-15, 19-24; Appendices C.3-C.6 and F.1-F.7. Use section headings rather than uploaded-file line numbers when applying changes to another revision. The source includes existing requirements, not proof they have been implemented.

[^p1]: **Privado ID, Introduction.** `https://docs.privado.id/docs/introduction/`. Supports the issuer-holder-verifier architecture, relation to iden3, credential proofs and off-chain/on-chain verification. Product descriptions are not independent assurance of deployment behavior.

[^p2]: **Privado ID, Profile.** `https://docs.privado.id/docs/category/profile/`. Describes the wallet API's general and private profiles. Do not generalize that documented default to every application or Billions service.

[^p3]: **Privado ID, Identity Wallet.** `https://docs.privado.id/docs/js-sdk/js-sdk-components/identity-wallet/`. Documents identity creation, profile creation and credential operations. Does not by itself establish equivalence to the white paper's entire device/recovery model.

[^p4]: **Privado ID, Circuits.** `https://docs.privado.id/docs/verifier/circuits/`. Describes state transitions, authentication and credential-query circuit variants. Capabilities and safety conditions are version-specific.

[^p5]: **Privado ID, V3 circuit (Beta).** `https://docs.privado.id/docs/verifier/v3-circuit/`. Describes optional nullifiers and linked proofs and displays a beta/trusted-setup warning. That warning must be reconciled with the exact release chosen for any implementation comparison.

[^p6]: **iden3 circuit source, V3 entry point.** `https://raw.githubusercontent.com/iden3/circuits/master/circuits/credentialAtomicQueryV3.circom`. The inspected entry point lists `issuerID` among public inputs. This is a moving-branch source observation, not a pinned deployed-version claim; archive a commit-specific reference before relying on it in a release comparison.

[^p7]: **iden3, Reverse Hash Service.** `https://docs.iden3.io/services/rhs/`. Documents public tree data, proof construction, and on-chain/off-chain storage options. Does not establish absence of network or access-pattern leakage.

[^p8]: **Privado ID, Set up Issuer Node API.** `https://docs.privado.id/docs/issuer/setup-issuer-core/`. Provides concrete software installation/configuration evidence. Installation instructions are not a security audit or production conformance certificate.

[^b1]: **Billions Privacy Policy.** `https://billions.network/privacy-policy`. Version 2.1.0, last updated 28 April 2026; particularly Sections 2.1 and 8. Describes the PoU service's biometric deduplication and processing. Use this as a provider declaration, not a measured accuracy result or a property of all Privado deployments. Detailed retention statements should be quoted only with their applicable credential and policy section.

[^b2]: **Billions launch announcement.** `https://billions.network/blog/privado-id-introduces-billions-the-first-global-human-ai-network`. Published 28 February 2025 and explicitly marked as legacy content. Supports historical relationship/positioning; not a sufficient description of current biometric processing or deployment maturity.

[^b3]: **Privado ID / Telefonica Tech announcement.** `https://billions.network/blog/telefonica-tech-partners-with-privado-id-to-drive-adoption-of-private-compliant-digital-identities`. Supports the existence of announced European integration work and proofs of concept, not blanket eIDAS certification or qualification.
