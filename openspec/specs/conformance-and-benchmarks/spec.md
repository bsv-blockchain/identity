# conformance-and-benchmarks Specification

## Purpose

How the app proves it conforms: the Spec §21.2 vector families wired into CI,
the negative-case suites that protect the privacy claims, hardware-bound NFC
testing around `expo-nfc-passport-reader`, and the §13.8 benchmark corpus that
must exist before any performance or maturity claim ships (Spec §21, §22.1, §23).

## Requirements

### Requirement: Vector-driven conformance in CI

The app's TypeScript conformance runner SHALL cover, as vector families, at
minimum: ECDSA/BRC-42 and §8.2 isolated derivation; the G.2 credential types
(layouts, headers, generators, blind issuance, G.R2 linking, holder binding,
canonical scalars, date and domain-tag edge cases); `pid` (G.R3) with input/
output encodings; predicate commitments (G.R4); accumulator states and
witnesses (G.R5); device credentials (G.R6); transition receipts (G.R7); and
the enrolment link relation (G.R8) as far as circuit pins allow — each with
positive AND negative vectors from the shared corpus (Spec §21.2, App. E).

#### Scenario: Cross-type substitution refused

- **WHEN** a `tier23-issuer` credential body is presented where a
  `tier1-registry` credential is parsed, with equal message count
- **THEN** parsing rejects on the type header before any cryptographic check.

#### Scenario: Scalar edge vectors

- **WHEN** vectors feed zero scalars, out-of-range values, and secp256k1
  scalars in `[r, n)`
- **THEN** all are rejected, and modular reduction is never applied where
  injectivity matters.

### Requirement: Full-transcript privacy tests

The suite SHALL pool BRC-103/BRC-104 and OID4VP presentation transcripts from
simulated colluding RPs — including failures and certificate responses — and
assert that no common parent identity key, hidden device key, root-linked
certificate, `n`-derived value, or root DID material appears across the pool;
no component may index or deduplicate by proof bytes (Spec §20.2, §21.2).

#### Scenario: Failed handshake leaks nothing

- **WHEN** a presentation aborts at consent with an over-broad request
- **THEN** the pooled error transcripts still expose no stable holder identifier.

### Requirement: Device-authorization negative cases

The suite MUST reject: removed, expired, or unlisted devices; stale accumulator
states; deactivated DIDs; wrong relationship keys; altered nonce/predicate/state
bindings; `s`-alone presentations; and attempted device self-authorization
(Spec §21.2).

#### Scenario: s-alone rejected

- **WHEN** a hand-built presentation proves credential possession without the
  G.R6 clause
- **THEN** the verifier policy engine refuses it under a Phase-1 profile.

### Requirement: Handover negative cases

The suite MUST reject: unrelated destination credentials, same-tag commitments
without an authorized transition, wrong old accounts, stale/forged receipts,
occupied destinations, and unauthorized destination devices — and for replay,
it asserts **double-effect** as the failure: a second submission that effects
a second durable transition, whatever the deployment's pinned second-response
behavior (`replay` rejection or idempotent completed-transition return)
(Spec §21.2, §8.10).

#### Scenario: Malformed handover refused (not replay coverage)

- **WHEN** a valid handover proof arrives with its RP nonce removed
- **THEN** rejection is deterministic and identical across verifier versions
  — and this case is recorded as **malformed-input** coverage only; the
  replay guarantee is proven by the identical-request double-submit case
  (below), never counted from this one.

### Requirement: Registry interaction tests

Tests MUST cover duplicate-live-tag rejection within one domain, atomic
replacement, crash/fork recovery, freshness bounds, and confirmation that
permitted fresh-secret replacement changes `pid` while ban persistence and
lifetime uniqueness are NOT implied; cross-provider uniqueness must fail
without an approved common domain (Spec §21.2, F.4).

#### Scenario: Reset changes pid

- **WHEN** a re-registration with fresh `s` completes for the same document
- **THEN** the new `pid` differs and no assertion of ban continuity is made.

### Requirement: Hardware-bound NFC testing

Because `expo-nfc-passport-reader` requires a development build on physical
devices (no Expo Go, no simulator), the pipeline SHALL run chip-session tests on
a named device farm: BAC with correct/mistyped MRZ (`INVALID_MRZ_KEY`),
`TAG_LOST` mid-DG2 recovery, master-list behaviours (bundled snapshot vs signed
`.ml` via `verifyMasterList`, refusing unsigned fetched lists, `PA_FAILED` on
unreadable lists), chunk-size fallback (256 → 160 bytes), and DG-hash verdict
consistency with an independent verifier (OpenSSL/BC) over
`verification.securityObject.sod`.

#### Scenario: SOD feeds n reproducibly (phase-scoped)

- **WHEN** two devices read the same passport — on a P0 build (no circuit
  bundle) and, in the P1 variant, on circuit-bearing builds
- **THEN** at P0 both base64-DER SODs are byte-identical and the parsed-field
  encodings match, with `n` recorded `unsupported (circuit pending)` — an
  honest tally entry, not a failure; at P1 the derived `n` additionally
  matches the vector-corpus value on both devices, including the cross-OS
  MRZ-render pair of the passport spec.

#### Scenario: Mistyped MRZ guidance

- **WHEN** BAC fails with `INVALID_MRZ_KEY`
- **THEN** the UI asks for a re-scan (chip rejected key) rather than claiming
  the document is forged.

### Requirement: Device benchmark corpus (phase-scoped)

Measurement obligations SHALL be scoped per phase so a Phase-0 release is
never blocked by Phase-1 machinery nor a Phase-1 claim made on Phase-0
numbers: **P0 claims** require read-time, baseline credential
receive/store/present latency, and failure rates per named device class;
**P1 claims** additionally require enrolment SNARK build time/memory,
presentation proof size and prove/verify times (cold and warm), accumulator
witness refresh traffic and time, and recovery/handover latency; **P2**
adds CDD provisioning flows. All measurements pin hardware, library, and
circuit versions (Spec §13.8, §21).

#### Scenario: No unmeasured claims

- **WHEN** release notes mention proving performance for a phase
- **THEN** they cite a corpus entry **of that phase** (device, version,
  cold/warm) or carry the "not measured" label; a Phase-1-style number quoted
  for a Phase-0 build fails the CI check against Spec §22.1 evidence labels.

#### Scenario: Phase 0 unblocked by Phase 1 measurements

- **WHEN** a P0-only release cuts with enrolment SNARK and handover
  benchmarks absent
- **THEN** its gate passes on the P0 measurement row alone and its
  declarations omit every private-profile and handover claim.

### Requirement: E2E lifecycle scenarios (phase-partitioned)

E2E suites (Maestro/Detox, real-device where NFC is involved) SHALL cover the
evidence-plan acceptance scenarios **partitioned by phase**: P0 — cross-RP
baseline presentation and credential ingestion/persistence/presentation with
P1/P2 features absent; P1 — cross-RP age predicates via the private path,
removal of a device retaining `s`, device-authorization enforcement; P2 —
recoverable CDD provisioning. The §21.4 reference flows run to the extent the
phase's flags allow. A phase's suite MUST pass with all later-phase
capabilities disabled — CDD must not appear in the P0/P1 gate (review
finding M1/phase gates).

#### Scenario: Device removed mid-relationship

- **WHEN** the removed device attempts a presentation after the freshness
  window, against a verifier enforcing current device authorization
- **THEN** the verifier rejects and the wallet's playbook (spec 12) is one tap away

### Requirement: Date-encoding closure vectors (round 3)

The suite MUST carry full-pipeline date vectors — issuance, proof generation,
independent verification — for the four boundary dates **1926-01-01**
(`enc` 27,759; positive, pre-epoch), **1969-12-31** (43,829), **1970-01-01**
(43,830), **1970-01-02** (43,831), plus epoch-straddle comparisons that
**publish the civil cutoff, the encoded cutoff scalar, and the per-holder
verdicts** computed civil-first (cutoff = refDate − k years, THEN `enc`):
`age_over_56` at refDate **2025-12-31** → cutoff 1969-12-31 (`enc` 43,829):
holder-1969-12-31 PASS (exact birthday, inclusive), holder-1970-01-01 FAIL;
at refDate **2026-01-01** → cutoff 1970-01-01 (`enc` 43,830): **BOTH pass**
(a verifier rejecting the exact-cutoff holder on their birthday has the
round-3 bug and MUST fail this vector). Dates outside
1850-01-01..2100-12-31 MUST yield `predicate-unavailable`; two-digit-MRZ
ambiguity under the v1 policy yields `predicate-unavailable`, with a
**mixed-candidate fixture** (e.g. `age_over_65` at refDate **2026-11-26**,
cutoff `enc(1961-11-26) = 40,872`: digits 260101 → candidates 1926-01-01
(`enc` 27,759, qualifies) and 2026-01-01 (`enc` 64,284, does not) — mixed)
and an **all-true fixture** for the DIFFERENT predicate `age_over_1` at its
own later refDate **2028-01-01**, cutoff `enc(2027-01-01) = 64,649`: the
same candidates both qualify (27,759 and 64,284 ≤ 64,649), while reusing
`age_over_65` at that refDate (cutoff `enc(1963-01-01) = 41,273`) would keep
the fixture mixed — the predicate change is part of the vector, yet v1 still reports `predicate-unavailable` pending the
interval mode) — every published vector names its refDate, encoded cutoff,
and per-candidate verdicts; identical ambiguous inputs MUST yield identical
answers across implementations.

#### Scenario: Epoch-straddle cutoff is inclusive and ordered

- **WHEN** holders born 1969-12-31 and 1970-01-01 each prove `age_over_56`
  at reference dates 2025-12-31 and 2026-01-01, against an independent
  verifier implementing the published vectors
- **THEN** at 2025-12-31 the older verifies and the younger fails on the
  range constraint (cutoff `enc` 43,829 < younger `enc` 43,830); at
  2026-01-01 BOTH verify (cutoff `enc` 43,830 inclusive) — no encoding
  wraps, no inclusive-cutoff holder is rejected, and any single-date
  implementation from round 3 fails this vector.

### Requirement: Corpus provenance and release evidence (review findings 3, 7)

Conformance claims SHALL name, per profile: the **corpus owner** (protocol
team), the **immutable corpus revision** pinned in the build, **independently
generated expected outputs** (never this implementation's own dumps), the
**companion Go runner** result (Spec §21.3 mandates at least TypeScript and
Go), and **EUDI reference-implementation results** for EU-boundary profiles.
The `did:bsv` producer/resolver family is the exception to "corpus not yet
produced" — its mainnet vectors exist in `bsv-blockchain/did-bsv` and MUST run
at a pinned revision. Release records tally **pass / fail / missing / skipped /
unsupported** separately — skipped-until-produced and unsupported-by-profile
are never folded into a pass rate — and keep three evidence classes
distinguishable: recorded fixtures (vector runs), physical-device results (NFC
matrix, benchmarks), and audited-construction evidence (review reports naming
revisions). A green self-generated run is not conformance.

#### Scenario: Missing vectors cannot pass silently

- **WHEN** the G.R2/G.R6/G.R8 vector families are still unpublished while BBS
  vectors are green
- **THEN** the release record shows those families `missing (external corpus
  pending)`, the capability declaration for affected modes stays off, and the
  headline summary claims no conformance for the pending profiles.

#### Scenario: Handover replay is a real replay

- **WHEN** the identical valid handover request is submitted twice — including
  a concurrent-delivery variant — to a stateful verifier
- **THEN** **exactly one durable account transition** is asserted in both the
  sequential and the concurrent case, and the second response is the
  deployment's single pinned behavior: rejected as `replay`, or an
  idempotent return of the already-completed transition (the expected
  response is a named vector field, not an implementation choice at test
  time) — proving replay semantics rather than rejection of malformed
  bytes (replaces the earlier nonce-removal scenario).

#### Scenario: Verifier-policy negatives travel in the corpus

- **WHEN** the mismatched-`holderBinding` join vector (spec 10) and the
  wrong-relationship-key PoP vector (spec 9) run
- **THEN** an independent verifier rejects each, and both vectors live in the
  pinned corpus, not app-local tests — and coverage is credited **per
  component reached**: a fixture resolved by local prover refusal records
  `local-refusal` and earns verifier-side coverage only if a transferable
  negative that an independent verifier consumes also ships; where none
  exists for a claimed verifier constraint, the release record marks that
  constraint's verifier coverage `missing` rather than passing it on the
  local oracle.

### Requirement: NFC physical cases include group interruption and date edges (review findings 12, 13)

The device-farm suite MUST additionally cover: interruption after mandatory
DG1/SOD reads producing a `failed` (not `unavailable`) DG11 state with clean
retry on physical Android; the negotiated-mode/result matrix per OS and device
class; and birth-date edge vectors — centenarian vs infant sharing MRZ year
digits, Feb-29 births, threshold day before/at/after — evaluated against the
verifier reference date on **both** platforms (passport spec, "Birth-date
provenance").

#### Scenario: Group-state regression gate

- **WHEN** a reader update changes optional-group error handling
- **THEN** the interruption suite must still distinguish `failed` from
  `unavailable`, or the release blocks.

### Requirement: Trust-root and resolver-staleness negatives (review finding 14)

Two named negative cases MUST join the suite: an **older genuinely signed master
list** with a plausible certificate count tested against the version policy
(passport spec); and a resolver presented with a valid historical inclusion
proof but insufficient current-state evidence, which must yield
`indeterminate`, not `active` (did-bsv spec, "SPV completeness").

#### Scenario: Stale root and phantom tip caught together

- **WHEN** the harness replays the stale-list vector and the phantom-tip
  resolution vector against the shipped drivers
- **THEN** both produce their named refusal results and telemetry records the
  refusal reasons without PII.
