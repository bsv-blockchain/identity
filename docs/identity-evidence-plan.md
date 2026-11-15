# Identity conformance evidence plan

Date: 11 September 2026. Status: test specifications and evidence backlog; implementation runs **not executed**, benchmarks **not measured**.

Review items: R09-R11. Dependencies: [reuse decision record](adr/0001-private-credential-reuse.md) (R08), [specification](../whitepaper.md) §§8, 10, 13, 20-21 and Appendices C/F.

This plan operationalizes existing requirements. It does not change the proof statement, define a production wire format, or replace the rest of §21. Evidence labels have the meanings in §22.1.

## 1. Observable contract

### Presentation inputs and outputs

The selected implementation needs a machine-readable signal manifest covering the proof and its enclosing protocol. This inventory is the requirements-level starting point; exact encodings, sizes and anonymity sets remain implementation deliverables.

| Boundary | Data and permitted observation | Required evidence / failure case |
|---|---|---|
| RP request and shared inputs | Authenticated RP identity/scope, predicates and tier policy, challenge/nonce, accepted accumulator states and freshness policy, proof-suite identifiers. | Canonical bindings and policy manifest; reject caller-selected scope substitution, altered predicates/challenges and stale or unauthorized states. Shared states/policies may narrow anonymity sets. |
| RP result and transport | `pid`, predicate truth, satisfied assurance, exact relationship key `Q_RP`, proof and declared shared inputs (§10.3). Explicitly disclosed values retain their identifying potential. | T1 transcripts across distinct RPs and repeat visits; reject substituted transport keys. No indexing by proof bytes. |
| Hidden proof witness | `s`, BBS credential `C` and its serial, hidden attributes, credential status witness; `n` and registry membership where required; root-DID binding, device credential, device-allowlist membership and hidden device secret. | Relation coverage for §10.3(a)-(g) and Appendix G, canonical input negatives and witness-leak checks. The RP receives neither root DID, device serial/key, `C`, its serial nor any `n`-derived value. |
| Device versus controller | Presenting device holds its permitted secrets and witnesses without routine control/recovery authority. | T2 and custody inspection; reject device self-authorization. State removal bounds future acceptance, not retained-secret correlation. |
| Issuer visibility | No issuer-hiding construction is adopted (§13.4), so presentations reveal their issuer. Public suite, trust-set and policy choices are recorded. | Test the declared profile without treating a `SHOULD` as an unconditional guarantee. |
| Full protocol transcript | Authentication headers, certificate requests and failures, redirects, retries, error bodies, logs and recovery/provider interactions. | Pool successful, denied and error transcripts; identify forbidden stable handles, root-linked certificates and cross-context key reuse. |
| Network and custody | IP/timing/device metadata, witness-fetch patterns and any remote proving/provider access. | Declared observation boundary and capture policy; do not claim network anonymity or hardware-only execution from a proof. Protect test secrets and use synthetic records. |

### Lifecycle observations and failures

| Operation | Who can observe what | Relation, limit and evidence |
|---|---|---|
| Enrolment | Wallet sees document material; registry sees its authorized off-chain registration record and deterministic tag. Chain observers see accumulator states and opaque hashes. | Supported AA and document PKI checks, operation/challenge binding, one active tag per declared domain. Document authenticity is not rightful-holder proofing. F.2/F.4 fixtures; reject unsupported assurance and duplicate live admissions. |
| Status refresh | Updater publishes state; witness service can observe access metadata. RP receives accepted common accumulator states and a hidden-status proof, not a root-DID lookup. | Current device allowlist for the document version, wall-clock freshness and update completeness (§10.6, C.3, G.R5). Test stale, unavailable, inconsistent and holder-selected historical states; record retrieval metadata. |
| Device addition/removal | Controller and state updater handle authorized changes; RP should not receive hidden device keys or serials. | Fresh proof of the device secret and device-allowlist membership under the current state. T2 tests the acceptance-window boundary and unaffected-device continuity. |
| Secret replacement | Registry processes the exact authorized old/new commitments and privately supplies the transition receipt. | Atomic replacement, same hidden tag, authorization and finalized receipt (F.4). Test races, wrong commitments, crashes and rollback. A new `s` can create new `pid` values; bans are not permanent across resets. |
| RP handover | The accepting RP intentionally learns the old-to-new account link. Other RPs are not given a public handover identifier. | Old-secret knowledge, exact receipt relation and currently authorized destination (§8.10). Reject unrelated valid credentials, same-tag substitutions without the exact transition, replay and occupied destinations. An eviction winner without old `s` uses separate RP recovery. |
| Delegated CDD | Custodian and escrow observe relationship provisioning. Company receives its bound package/share; authorized recovery need not disclose plaintext to the company. | Independent relationship anchors, locators, keys, snapshots and shares; countersignatures and recovery before acceptance (C.6). T3 covers substitution, unavailable escrow and trigger policy. Two share holders can collude; full identity disclosure defeats the relevant identity-unlinkability claim. |
| Controller compromise | Attacker may change authoritative DID state, unlike a device-only attacker. | Separate §8.10 recovery/denial-of-service fixtures and declared custody boundary. Device removal alone does not establish controller-compromise recovery. |

For a competitor baseline, inspect every input/output of the pinned circuit and its enclosing authentication/state protocol. Record profile ID, issuer ID, link ID and nullifier lifetimes and scopes rather than classifying every public signal as globally identifying. Pin optional-check policies and stateful reuse enforcement. Record unavailable evidence as unknown, not absent functionality.

## 2. Acceptance scenarios

Every run needs a revision, proof-suite/configuration hash, synthetic fixtures, expected outcomes, actual outcomes, annotated transcripts and retained evidence location. An empirical transcript check supports privacy evaluation; it is not a mathematical proof of unlinkability.

### T1: private age predicate across relying parties

Status: **not executed**. References: §§8.2, 10.3-10.6, 14, 20.2, 21.2.

Use synthetic credentials, a declared assurance tier, a pinned suite, authenticated RPs A/B, accepted current accumulator states and a legitimate device. A Tier-1 fixture proves the document's age attribute, not rightful holding or acceptance under a legal age-assurance regime.

Present to A twice and B once. A should receive the same `pid`; B a different one. Each verifies the required predicates, assurance and current-device proof, and authenticates the correct isolated relationship key.

Attempt scope substitution, a wrong RP identity, replay, altered predicate/state/challenge bindings, substituted relationship keys and root-linked certificate requests. Pool successful, denied and error transcripts. Check for root DIDs, hidden device/parent keys, credentials or serials, document tags and other forbidden stable handles. Record shared policy/state inputs and network metadata as permitted limits, not as absent observations.

Evidence: fixture and signal manifests, expected/actual verifier decisions, annotated full transcripts and a statement of the limits of the empirical check.

### T2: remove a device that retains `s`

Status: **not executed**. References: §§8.9-8.11, 10.3(g), 10.6, 20.3, 21.2.

Authorize two devices with independent authorization keys and derivation seeds. Give the simulated compromised device its legitimate `s`, credentials, keys and old witnesses, but no control/recovery authority. Remove it through an authorized DID update and publish current state. The unaffected device should continue with the same account pseudonym and valid authorization.

Pin the acceptance-window rule and test immediately before, at and after its boundary, with expected decisions derived from that rule. After the allowed window, reject the removed device using old states or fresh challenges. Reject `s` alone, device self-authorization, unauthorized replacement and handover lacking the required control/receipt conditions.

Evidence: accumulator-state timeline, freshness policy, retained-secret attack fixtures and verifier decisions. The removed device still knows `s` and can derive pseudonyms; revocation does not erase correlation knowledge. Controller compromise is a separate lifecycle test.

### T3: CDD onboarding with recoverable records

Status: **not executed**. References: §§10.9-10.10, 21.2 and C.6.

Use a synthetic versioned identity record, two company relationships, an accredited-role test fixture, a custodian and escrow. Provision independently salted anchors, locators, grant keys, encrypted snapshots and shares. The role fixture simulates authority and is not provider accreditation.

Verify the holder/device proof, holder grant and both receipt signatures, all package bindings, freshness and challenge. Before acceptance, recover the exact snapshot with company-plus-escrow material inside the authorized custodian/escrow processing boundary, without unnecessarily giving the company plaintext. Check that the recovered record opens the correct anchor.

Reject substituted record versions, anchors, recipient keys or shares; missing/mismatched signatures; expired/replayed receipts; unavailable recovery material; and reused relationship artifacts. Exercise voluntary and compelled retrieval using simulated authorized triggers, following the paper's stated policy. Revocation of a voluntary grant does not establish cancellation of statutory access. Keep confidential regulatory test events out of holder-visible logs.

Evidence: synthetic packages, signature/binding results, recovery record, trigger/status results and each party's visibility. Custodian and escrow observe provisioning; two share holders can collude. A passing test proves neither provider honesty nor legal acceptance.

### Remaining regression suite

T1-T3 supplement, not replace, §21.2. Retain canonical-field and domain-tag negatives, malformed inputs, supported-AA coverage and CA-only rejection, exact-transition handover, unrelated-credential and same-tag substitution rejection, registry concurrency, crash/fork recovery, custody and EU-boundary interoperability tests. Results remain **not executed** until linked run artifacts exist.

## 3. Benchmark protocol

Status: **not measured**. Reference: §13.8. Select a Privado configuration only after the reuse investigation identifies its exact statement and wrapper policies.

Record hardware/OS, software and enrolment-circuit commits, security parameters, enrolment setup/key hashes, credential and document algorithm coverage, data sizes, local/remote proving location, state-update/finality assumptions and network conditions. Separate cold and warm runs and publish harness commands, run counts, raw samples, failures and the statistical summary method.

| Flow | Measurements | Comparison boundary |
|---|---|---|
| Enrolment | Passport algorithm coverage, proving latency distribution, peak memory, failures, state publication/finality delays and operating cost. | Compare the same authenticity, AA freshness, proofing and registration guarantees. |
| Presentation | Proving/verification latency distributions, peak memory, proof/public-input bytes and verifier cost. | Credential binding, predicates, scoped identity, device authorization and current status must be named; unmatched guarantees are **not comparable**. |
| Status refresh | Witness traffic, latency, availability failures, update lag and observable requests. | Pin cache state, accepted-state freshness and updater/availability assumptions. |
| Recovery/handover | Transition and witness costs, recovery latency, failure rate and acceptance outcomes. | Match authority, receipt binding and old-secret assumptions. |
| CDD provisioning | Package sizes, provisioning/recovery latency, availability failures and service cost. | Match provisioning, record integrity, observation and recovery boundaries. |

A standalone age predicate is a useful component baseline, not an equivalent full-profile benchmark. Chain fees are one cost item alongside proving, storage, witness delivery, operators, recovery and CDD services. Missing measurements are never zero. No throughput or cost winner is claimed before comparable results exist.

## 4. Evidence backlog and completion criteria

| Work item | Artifact required | Current status |
|---|---|---|
| E1: observable contract | Machine-readable signal/wrapper inventory and requirement-to-negative-case mapping for every selected flow. | Requirements inventory above; implementation-specific manifest pending. |
| E2: component selection | Completed ADR with immutable versions, license inspection, relation gaps and assurance/setup provenance. | Proposed; production selections deferred. |
| E3: conformance implementation | Full-profile code, positive/negative fixtures, runner and reproducible results, including T1-T3 and all §21.2 regressions. | Not executed. |
| E4: matched benchmarks | Pinned configurations, raw samples and flow/component comparisons with unmatched properties labeled. | Not measured. |
| E5: independent review | Named report covering the exact composition, dependencies, custody boundary and corrections. | Outstanding. |
| E6: external acceptance | Applicable interoperability results, provider agreements and certification/acceptance evidence for each claimed stage. | Outstanding; separate from cryptographic testing. |

E1 informs E2; accepted selections precede E3 and E4. E5 reviews the pinned composition. E6 depends on the claimed deployment stage and cannot be inferred from E3-E5. Agent and organizational identity (R12) remain deferred and are not added to this implementation scope.
