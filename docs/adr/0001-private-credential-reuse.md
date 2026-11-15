# ADR 0001: private-credential reuse boundaries

Date: 11 September 2026. Status: proposed; production component selections pending.

Review item: R08. Related: [evidence plan](../identity-evidence-plan.md), [critical assessment](../../privado-billions-review-response.md).

## Context

The [specification](../../whitepaper.md) fixes BSV control and authentication interfaces and the complete §10 proof relation. Privado/iden3 offers overlapping credential, profile, circuit and status infrastructure. An earlier educational proof of concept in this repository used Circom tooling, `iden3/go-rapidsnark` verification and `iden3/go-iden3-crypto` Poseidon; reuse is not a new principle for this repository.

Since the November 2026 suite alignment (specification Appendix G), presentation uses BBS signatures on BLS12-381 with Sigma proofs and pairing accumulators, shared with the Mandala stablecoin's credential layer. iden3's BN254, Poseidon and Groth16/Circom tooling no longer matches the presentation relation. Its fit for the Tier-1 enrolment circuit, which moved to the BLS12-381 scalar field, needs re-evaluation before any reuse.

Those imports do not establish compatibility with the BBS credential suite, private current-device authorization, authenticated RP scope binding, BSV state resolution or receipt-bound migration. The comparison source pin is evidence for selected circuit observations, not a production dependency selection.

## Decision boundary

Preserve the normative interfaces and proof relation while evaluating reuse. No wholesale stack adoption, circuit modification, biometric gallery or new chain adapter is approved by this record. No implementation or license clearance is claimed.

The alternatives are:

| Alternative | What it could reuse | What still needs evidence |
|---|---|---|
| Selective component reuse | Parsers, schema utilities, cryptographic primitives, tree/witness tooling or compatible proof components. | Exact versions and licenses; canonical encodings, caller policies, side channels and integration tests. |
| Bridged integration | Existing credential issuance or verifier infrastructure behind explicit BSV adapters. | Authenticated state mapping, credential-format boundaries, device authority, transcript privacy and any extra trusted operator. |
| Separate implementation | Code for relations or lifecycle rules not met by selected components, retaining suitable lower-level libraries. | Necessity of each new component, equivalent tests, maintenance cost and independent review of the composition. |

Changing a DID prefix does not establish protocol compatibility. Separately signed credential formats require their own verification; a source signature does not automatically transfer between encodings. Circuit changes require a fresh assessment of setup artifacts and upstream audit applicability. Chain adapters can change availability, freshness and trust assumptions even when the cryptographic primitive is unchanged.

## Component dispositions

All production choices are **deferred pending evidence**. The table identifies candidate routes, not accepted implementation decisions. After investigation, each row should record one of: reuse unchanged, adapt, reuse lower-level primitives only, implement separately, or defer.

| Area | Candidate route to evaluate | Evidence needed before selection |
|---|---|---|
| Credential/schema handling | Reuse unchanged utilities or adapt interfaces. | Claim encodings, canonicalization, signature/attestation binding, format boundaries and pinned dependency licenses. |
| BBS and Sigma libraries | Evaluate BBS and blind-BBS implementations against the pinned drafts. | Draft version, ciphersuite, generator derivation against the Appendix G table, blind-issuance interface, constant-time behaviour and pinned dependency licenses. |
| Status and witness retrieval | Evaluate pairing-accumulator and witness-update libraries; RHS-style tree retrieval no longer matches the profile. | Accumulator scheme, witness-update protocol, authenticated current states, updater completeness, trapdoor custody, failure behavior and retrieval metadata. |
| Credential-query circuits | Re-evaluate: presentation no longer uses circuits, so reuse is limited to enrolment-circuit components re-targeted to the BLS12-381 scalar field. | Public/private signal inventory, authenticated scope and credential binding, §10.3(a)-(g) coverage, optional-check policy, setup/key provenance and review scope. |
| Identity/authentication | Evaluate primitives and adapters against the existing BSV interfaces. | Genesis/profile assumptions versus `did:bsv`, isolated BRC contexts, control/device separation and hidden current-device authorization through BBS device credentials. |
| Chain adapters | Evaluate a separate adapter, not an implicit DID-method port. | State authentication, SPV/current-state boundaries, accepted roots, rollback/finality, availability and application transaction binding. |
| Passport enrolment | Evaluate reusable signature/PKI components before a complete enrolment adapter. | Passive authentication, supported AA algorithms and challenge binding, document coverage, registry admission and atomic transitions. |
| Lifecycle and CDD | Evaluate existing components against the specified workflow before building new orchestration. | Exact old/new transition receipts, authorized destination checks, independent CDD packages/shares, recovery before acceptance, trigger policy and observation limits. |

## Required selection record

For each candidate, record repository/package, immutable revision, transitive dependencies, license files at those revisions and intended distribution model. Licensing remains **not assessed** for production selection; earlier library-table labels are not a substitute for inspecting those artifacts.

Also record the supported proof relation, all public signals and wrapper checks, parameter and key hashes, setup provenance, named audit revision/scope, and reproducible positive and negative integration results. Missing artifacts remain **unknown**. An upstream audit applies only within its stated scope; publication or successful installation is not independent review.

The [evidence plan](../identity-evidence-plan.md) supplies the acceptance and benchmark work. A component choice is ready for acceptance only when its gaps, required new code, maintenance responsibility and effect on the normative profile are explicit. Any proposed requirement change needs a separate decision. Organizational and agent profiles remain deferred (R12).
