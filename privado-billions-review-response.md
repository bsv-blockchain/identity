# Critical assessment of the Privado / Billions review

Assessed: 11 September 2026. Input: [downloaded review](https://github.com/bsv-blockchain/identity/blob/1d53753632c2d1e93b178b5a753830a5456ea54b/claude-code-review-privado-billions.md), removed from the tree in commit be989cd.

Follow-up: the documentation changes were applied on 11 September 2026 after user approval. The assessment below describes the pre-edit source snapshot; [CHANGELOG.md](CHANGELOG.md) records dispositions, and the [reuse record](docs/adr/0001-private-credential-reuse.md) and [evidence plan](docs/identity-evidence-plan.md) track pending engineering work. No implementation results or external acceptance are implied.

## Conclusion and scope

The review identifies genuine inconsistencies in the main paper's comparison and privacy wording. Its recommendations are mostly sensible, but several are already requirements, some need newer evidence, and none establishes architectural superiority, production feasibility, legal acceptance, or a need to adopt another stack.

The supplied SHA-256 exactly matched `whitepaper.md` when assessed, before the follow-up edits:

```text
b7479fc8e3ff86f678c206e808942fcdf288de5e596d7e04e022ef04d7ff2c15
```

This assessment inspected the review, relevant sections of all four local papers, primary external documentation, and pinned iden3 circuit source. It did not execute the proof of concept, verify ceremony transcripts or deployed proving keys, audit either system, or independently validate the legal analysis. The review's P0/P1 labels describe work order, not vulnerability severity.

The assessment itself changed no papers, generated publications or downloaded review. The later authorized documentation pass is recorded above; pre-existing workspace edits are preserved. Production architecture selections remain pending.

## Disposition of every recommendation

| ID | Verdict | Evidence and bounded action |
|---|---|---|
| R01 | Accept the comparison correction; do not infer novelty. | `whitepaper.md` §22 uses “decentralised on-chain trust” despite F.5's accountable-controller baseline. Sections 1 and 24 already acknowledge composition and outstanding implementation. Rewrite §22 consistently; do not suggest that a BSV composition is itself proven novel or superior. |
| R02 | Accept for §22; qualify the repository-wide scope. | The main table omits Privado. `summary.md` and `technical-whitepaper.md` already include a combined Privado/Billions row. Separate toolkit capabilities from named service policies there, rather than reporting a universal omission. The distinction is supported by the [Privado introduction](https://docs.privado.id/docs/introduction/) and the historical [Billions launch announcement](https://billions.network/blog/privado-id-introduces-billions-the-first-global-human-ai-network). |
| R03 | Accept the concrete wording defect; keep the competitor claims narrow. | Main §13.2 describes same-verifier presentations as uncorrelated, while §§10.4 and 13.8 intentionally preserve `pid`. Technical §9 already makes the credential-proof distinction. Private profiles are documented; public `issuerID` is not evidence that a holder is globally identified. See the circuit checks below. |
| R04 | Accept the three-way distinction; supplement the source history. | Document authenticity, accountable holder matching, and person deduplication are different properties. The paper largely says this already. Billions' PoU policy supports a service-specific biometric observation, but newer non-biometric marketing prevents a simple “old non-biometric / new biometric” account. See below. |
| R05 | Accept as a summary correction, not a newly discovered protocol gap. | §§7.6, 13.7, 19.6 and F.5 already separate off-chain verification, anchored evidence and operator trust. Correct §22. If an application claims transaction enforcement, its authorization mechanism needs its own specification; the comparison must not invent one. Privado documents [distinct verifier and state-transition circuits](https://docs.privado.id/docs/verifier/circuits/), not an automatically equivalent BSV enforcement model. |
| R06 | Accept restrained positioning; no new legal conclusion. | §§10.9–10.10, 16–19 and C.6 already specify optional CDD, observation limits and external gates. Failure to find an equivalent competitor specification is not proof that none exists. The [Telefónica partnership announcement](https://billions.network/blog/telefonica-tech-partners-with-privado-id-to-drive-adoption-of-private-compliant-digital-identities) establishes announced integration work, not certification. Companion claims that Privado has “no defined eIDAS-notification path” are stronger than the reviewed evidence supports. |
| R07 | Accept evidence labels; reconcile versions before publication. | §22's affirmative cells overstate the status stated in §§21 and 23. Appendix E calls vectors “published” while saying they are to accompany the reference implementation. The V3 beta warning is real, but the published release record must also be considered; see below. Evidence labels should attach to particular capabilities and artifacts, not form a single project-wide maturity score. |
| R08 | Accept an evaluation task, not a reuse decision. | The PoC already names and imports `iden3/go-rapidsnark` and `iden3/go-iden3-crypto`, alongside Circom tooling. The review did not inspect this companion. Reuse is not starting from zero, but educational code does not demonstrate a compatible production stack. Licenses, interfaces, modified circuit relations, setup artifacts and audit applicability still need component-specific investigation. |
| R09 | Accept an evidence artifact; avoid restating the specification. | §§8, 10, 20 and 21 already cover observation boundaries, device compromise, freshness and migration. An inventory connecting those requirements to public inputs, outputs, transport, errors and logs would make them testable. Empirical absence of an observed identifier is not a proof of unlinkability. |
| R10 | Accept test specifications, not missing security requirements or results. | The three scenarios operationalize existing requirements in §21.2. In particular, C.6 already requires company-plus-escrow recovery before acceptance in the authorized processing boundary. No test was executed in this assessment. Preserve the other required regressions. |
| R11 | Accept matched benchmarking as future evidence. | §13.8 already requires full-flow measurements. A Privado component baseline is useful even if no equivalent full profile exists; label the mismatch. No measured cost, throughput, mobile feasibility or performance advantage follows from either paper or a published SDK. |
| R12 | Accept scope acknowledgement; defer architecture. | Current [Billions Know Your Agent positioning](https://billions.network/blog/billions-know-your-agent) independently supports the broader advertised scope. This does not establish implementation quality or legal authority. The paper's deliberate organizational-identity deferral is not a cryptographic defect. |

## External assertions that need particular care

### V3: the beta page is not a sufficient current-release assessment

The [V3 documentation](https://docs.privado.id/docs/verifier/v3-circuit/) labels its described profile beta and warns about setup. However, the repository published non-prerelease **v2.0.0 on 15 January 2026**, describing it as the “V3 trusted setup version.” Its release notes also identify outstanding Universal-circuit work. The review already cautions against generalizing the beta warning; the release is missing evidence needed to apply that caution. [Release record](https://github.com/iden3/circuits/releases/tag/v2.0.0).

The release resolves to `62b65d3cca3c07efc8269f8da56b21fa7dec650a`. Inspected branch head was `360715607a240041f49eb46c543fc450051c4cb7`; the intervening changes concern Universal/linked-query files and tests, not the ordinary off-chain V3 files discussed below.

This does **not** establish that a selected application deploys those circuits, that its keys match a verified ceremony, or that an independent audit covers the selected configuration. The older [iden3 phase2ceremony repository](https://github.com/iden3/phase2ceremony) describes v0.1.0 circuits and cannot supply V3 provenance merely because it belongs to the same organization.

### Private profiles and public circuit signals: inspect scope, not just names

The [profile documentation](https://docs.privado.id/docs/category/profile/) describes both general and private profiles. The [identity-wallet API](https://docs.privado.id/docs/js-sdk/js-sdk-components/identity-wallet/) supports creating a profile for a verifier. These substantiate the review's rebuttal of “always exposes a global DID”; they do not establish that every application selects or authenticates those profiles safely.

At the pinned source revision:

- The [V3 entry point](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/credentialAtomicQueryV3.circom) includes public `issuerID`. That identifies an issuer, not necessarily an individual holder. It is one observation, not a complete transcript analysis.
- The [off-chain circuit](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/offchain/credentialAtomicQueryV3OffChain.circom) also outputs `userID`, `merklized`, `issuerState`, `linkID`, `nullifier` and `operatorOutput`. It includes optional revocation checking. A selected comparison must inspect these signals and the caller's policy, authentication and state checks.
- [Profile selection](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/lib/utils/idUtils.circom) returns the genesis identifier for zero profile nonce; otherwise it derives a profile identifier. Verifier-specific nonce assignment is not equivalent to having the authenticated verifier identity directly in this derivation. The surrounding protocol still needs inspection; this observation alone is not an exploit finding.
- [Nullification](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/lib/utils/nullify.circom) hashes genesis identity, claim-subject profile nonce, schema, verifier ID and session ID. It yields zero if any of three gating inputs—claim-subject profile nonce, verifier ID or session ID—is zero. It is not simply a document/person identifier or credential hash. A nonzero repeated-use identifier still needs a verifier to remember and reject prohibited reuse.
- [Linked-proof identification](https://github.com/iden3/circuits/blob/360715607a240041f49eb46c543fc450051c4cb7/circuits/lib/linked/linkId.circom) depends on the credential hash and link nonce; a zero nonce disables it. Its presence is not evidence of an unavoidable global credential identifier.

The proposed BSV profile's issuer-set hiding remains conditional and a `SHOULD` (§§10.5, 13.4). It must not be compared as a universally implemented advantage. Identifying disclosures can also correlate presentations despite fresh credential proofs.

The [Reverse Hash Service documentation](https://docs.iden3.io/services/rhs/) supports the narrower claim that published tree data can be used to construct status proofs without an interactive issuer decision on each presentation. That does not remove dependencies on timely state publication, data availability, trusted state updates, or retrieval-metadata analysis.

### Billions: policy and marketing must be scoped to services

The [privacy policy](https://billions.network/privacy-policy), version 2.1.0 dated 28 April 2026, describes PoU liveness and 1:N facial-template comparison through idOS. Its retention provisions refer to credential validity up to five years, alongside withdrawal and deletion conditions. This is a provider declaration, not an audited accuracy result, a simple unconditional five-year retention rule, or proof of permanent person uniqueness. It must not be generalized to all Privado credentials or all Billions flows.

The [February 2025 launch announcement](https://billions.network/blog/privado-id-introduces-billions-the-first-global-human-ai-network) is indeed marked legacy. But the [Stable.xyz partnership post of 3 July 2026](https://billions.network/blog/billions-network-x-stable-xyz-verified-identity-for-the-agentic-economy) also says “No biometrics,” in an agent-linked identity context. Different service scope or inconsistent provider descriptions could explain the apparent tension; these sources do not settle which. Neither blanket label—biometric or non-biometric—is defensible for the whole stack from this evidence.

### What the review cannot establish

Its proposed contribution statement is a reasonable description of this specification, not an exhaustive prior-art search. Calling the optional CDD workflow distinctive does not establish uniqueness. Published software establishes the existence of implementation artifacts, not equivalence to the full §10 proof or production suitability. Likewise, announced eIDAS work does not establish certification, while absence of a certificate in these sources does not prove that no relevant route or acceptance exists.

## Acceptance scenarios: useful, but all unexecuted

| Scenario | Keep | Qualification |
|---|---|---|
| T1: A twice, B once | Stable A pseudonym, distinct B pseudonym; authenticated scopes; successful and failed full-transcript inspection. | Distinct identifiers alone do not establish unlinkability. A Tier-1 age fixture concerns the authenticated document attribute, not independently established rightful holding or legal acceptance. |
| T2: removed device retains secrets | Reject after the specified stale-root acceptance window while the unaffected device continues. | Revocation does not erase `s` or its correlation power. Device compromise and controller compromise require separate fixtures. |
| T3: CDD provisioning and recovery | Exact record/version/recipient binding, independent relationship artifacts, pre-acceptance recovery and negative cases. | This is already required in C.6. Recovery stays in the authorized boundary; it is not a demand to disclose plaintext to the company. Passing it cannot prove provider honesty, absence of collusion or legal acceptability. |

Handover receipt binding, AA, registry races, crash/fork recovery and malformed-input tests remain necessary. These three demonstrations cannot stand in for the whole conformance suite or independent review.

## Recommended patch and evidence backlog

The verified documentation work is focused:

1. Correct main §22's contribution, trust and evidence claims; add a directly scoped Privado/iden3 comparison and separately attributed Billions service observations. Remove categorical competitor incapability claims unsupported by the selected sources.
2. Correct main §13.2's whole-presentation unlinkability wording without changing stable `pid`, issuer-hiding requirements or the proof relation.
3. Align the existing companion comparison rows; qualify their unsupported eIDAS-path negatives. Do not duplicate the extensive device, CDD and legal caveats already specified.
4. Clarify Appendix E's future vector-publication status. Preserve the distinction between specified, implemented, tested, independently reviewed and externally accepted evidence.

Engineering decisions remain open, in this order:

1. Inventory the full §10 relation and each party's observations across presentation, refresh, enrolment, replacement, handover and CDD; map each requirement to a failure case and evidence artifact.
2. Evaluate reuse component by component against that inventory. Record exact versions, licenses, missing relations, state assumptions, setup dependencies and audit scope before selecting unchanged reuse, adaptation, separate implementation or deferral.
3. Implement the selected profile and execute T1–T3 plus the existing regression suite. Publish fixtures, configurations and results; until then, status is **not executed**.
4. Benchmark matched components and full flows separately, with cold/warm runs, device and network assumptions, failures and total operating costs. Unmatched properties are **not comparable**; absent measurements are **not measured**.
5. Commission independent review of the pinned composition; seek external acceptance separately where required. Agent and organizational profiles remain deferred.

The review's proposed matrix is therefore a useful outline, not publication-ready verified text. Adopting it verbatim would leave the release-history gap, incomplete biometric source history and several unsupported comparative inferences unresolved.
