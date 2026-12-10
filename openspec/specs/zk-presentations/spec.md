# zk-presentations Specification

## Purpose

Building and verifying the zero-knowledge statement at the heart of Spec §10.3:
one composed proof that the holder has a validly signed, active credential; the
requested predicates hold; `pid` derives from its hidden `s`; registry
membership holds where required; and a currently authorized device under the
same DID co-signed the session. Plus the Phase-0 fallback modes that ship
before it (Spec §10, §13, Appendix G).

## The composed statement (Phase 1)

```mermaid
flowchart LR
  subgraph Proof["One composed proof (Fiat-Shamir, BLS12381G1-SHA256)"]
    R1["G.R1 possession<br/>randomized BBS proof of the credential"]
    R3["G.R3 pid<br/>pid = s·H2C(scope), same hidden s"]
    R4["G.R4 predicates<br/>fresh Pedersen V = m·g + ρ·h + range/set proof"]
    R5a["G.R5 registry membership<br/>hidden serial ∈ registry active set"]
    R6["G.R6 device authorization<br/>device-auth cred · same holderBinding ·<br/>deviceSerial ∈ device allowlist ·<br/>validFrom/Until range · knowledge of d"]
    R5b["G.R5 credential status<br/>serial ∈ issuer allowlist (Tier-2/3)"]
  end
  IN["Inputs: credential witness, device credential,<br/>accumulator state envelopes, scope, Q_RP,<br/>verifier identity, predicate policy, nonce"] --> Proof
  Proof --> OUT["Revealed: pid · predicate truths · tier claim(s) ·<br/>Q_RP · shared policy/state ids · issuer key (until issuer-hiding pinned, G.7)"]
  HID["Hidden: root DID · device key D · credential C + serial ·<br/>d · n and all n-derived values · undisclosed attributes"]
```

Fiat-Shamir challenge binds
`H_tag("bsv-device-presentation-v1", scope_RP, Q_RP, verifier_identity, predicate_policy, nonce, accepted_state_versions)`
(§10.3(g)). Constructions for G.R2/G.R6/G.R8 and the composition route are
*Open* (G.7): the prover MUST take them as parameterized modules, not inline
assumptions.

## Requirements

### Requirement: Full §10.3 statement under Phase 1

When `phase1.enabled`, a conforming presentation SHALL prove, in one bound
statement: (a) credential `C` carries hidden `s` (and `n` where a uniqueness
guarantee applies); (b) `C` is attested by a source trusted at tier ≥ `t`;
(c) `C` is current (not revoked/expired); (d) every requested predicate holds;
(e) `pid = PRF(s, r)` per G.R3; (f) registry-credential membership in the
current active set where a registry guarantee applies, proven without revealing
which member; (g) device authorization per G.R6 with the §10.3(g) transcript
binding, and transport control of exactly `Q_RP` (Spec §10.3).

Where a request **joins credentials**, the statement obligations are
**per-role** (Spec §10.3(f)–(g), G.2; device layout per credentials spec —
the `device-auth` credential signs `deviceSerial`, `holderBinding`, `d`,
`documentVersion`, `validFrom`, `validUntil` and carries **no hidden `s`**):

- **Registry + Tier-2/3 issuer + CDD join:** the statement MUST prove
  equality of the hidden `s` **and** the hidden `holderBinding` across every
  joined signature-bearing credential. Equality was checked at issuance
  (G.R2) and must not be assumed later: after a DID re-binding `s` can stay
  the same while `holderBinding` differs, and stale joined credentials must
  fail verification, not silently combine (credentials spec,
  "Linked-credential staleness"). The verifier enforces this as a statement
  obligation — issuance-time checks and public metadata do not substitute.
- **Device authorization join:** the statement MUST join the `device-auth`
  credential on `holderBinding` equality with the identity credential's
  `holderBinding`, prove possession of that credential together with
  knowledge of its scalar `d` (its private counterpart), and the verifier
  MUST enforce current device-allowlist membership and the §10.3(g) session
  binding. It MUST NOT demand a hidden-`s` equality over the device
  credential — no such message exists, and requiring one rejects every
  correctly provisioned holder.

#### Scenario: Independent verifier accepts the complete proof

- **WHEN** an independent verifier implementation checks one complete
  presentation assembled per the published six-field `device-auth` layout —
  identity + registry credentials joined on hidden `s` and `holderBinding`,
  device credential joined on `holderBinding` with `d`-possession and active
  membership
- **THEN** it **accepts**, and this positive fixture is mandatory: negative
  tests alone cannot certify the join, since a verifier that rejects
  everything passes every negative.

#### Scenario: Registry binding and device binding vary independently

- **WHEN** two negative fixtures are presented — (a) registry/issuer
  credentials whose hidden `holderBinding` differs while `s`, signatures,
  membership and device authorization are valid, and (b) a valid device
  credential whose `holderBinding` differs from the identity credential's
  while every hidden `s` matches — each against the positive fixture's
  verifier; **each fixture labels which relation is deliberately varied**
- **THEN** the labeled relation's boundary rejects: the local prover refuses
  to build from inconsistent witnesses where it holds both witnesses, or an
  independent verifier rejects the delivered proof; either outcome
  constitutes pass, matched to the label — and a relation-specific public
  diagnostic is REQUIRED only if the chosen construction actually exposes
  one (G.7 proof composition is open); "verification failed" without a
  reason code passes when a reason is not universally available, but a
  verifier that **accepts** either labeled fixture fails the suite.

#### Scenario: Minimum disclosure held

- **WHEN** an RP requests "tier ≥ 1 AND age_over_18, unique enrolment"
- **THEN** the reveal set is exactly {`pid`, predicate truths, tier claim,
  `Q_RP`, shared policy/state identifiers, **issuer key under the selected BBS
  profile**} — matching the issuer-visibility requirement below — and nothing
  else.

#### Scenario: s alone cannot present

- **WHEN** a prover has valid `s` + credential witness but no device credential
  matching the current device allowlist
- **THEN** proof building fails locally (`E_DEVICE_REVOKED`), and a
  hand-crafted proof without the `d` clause fails verifier policy checks.

#### Scenario: Mismatched DID bindings rejected (negative vector)

- **WHEN** a joined presentation is validly signed, registry membership and
  device authorization verify, and the hidden `s` matches — but the registry
  credential's `holderBinding` differs from the identity credential's (post
  re-binding staleness)
- **THEN** an independent verifier rejects the proof, and the vector ships in
  the conformance corpus (§21.2).

### Requirement: Predicate proofs (Layer B) — dates, reference clock, cutoffs

Predicates over hidden attributes SHALL use G.R4: a fresh Pedersen commitment
`V = m·g + ρ·h` in G1 to the credential message, proof that `V` commits to that
message, and a range/set-membership proof (e.g. Bulletproofs) over `V`; an
issuer-signed boolean claim (e.g. `age_over_18: true`) disclosed directly is an
acceptable alternative when held (Spec §13.2, G.R4).

#### Scenario: Range proof ships

- **WHEN** the request is `age ≥ 21` and no boolean claim exists
- **THEN** the prover builds a range proof from `birthdate`'s hidden message,
  and the consent sheet states that proof size/latency grow with the statement.

Age predicates additionally MUST: take the **reference date from the verifier's
request** (never device clock), subject to the admissible reference-date
policy below; compare at day resolution (offset day-count
`enc(D)` per the derivation table, spec 3 — comparisons straddle the Unix
epoch without wraparound inside the supported interval; the reference date is
encoded the same way and MUST itself fall in the interval or the request is
refused); define the cutoff **inclusive**
(`age_over_18` ⇔ `birthdate ≤ refDate − 18y` — a holder born exactly on the
cutoff IS of age, and a verifier rejecting them has an off-by-one bug); and
apply the ambiguity policy (personhood spec, date representation): under the
**v1 policy**, ambiguous provenance (two-digit MRZ year — passport spec,
"Birth-date provenance") yields `predicate-unavailable`, never a guess; the
conservative-positive interval mode (positive iff ALL candidates qualify —
for `age_over_k` that is the YOUNGEST, latest-birth-date candidate still
qualifying, `enc(max) ≤ cutoff`, proven over both signed candidate
endpoints) is a declared extension gated on the pinned G.R4 construction.

#### Scenario: Skewed clock cannot flip the verdict

- **WHEN** the device clock is a day behind and the holder reached the
  threshold age that day per the verifier's reference date
- **THEN** the built proof reflects the verifier's date, and a device-clock-only
  build path fails its unit test.

### Requirement: Admissible birth-date predicate form

Birth-date predicates SHALL be only integer-year `age_over_k` or
`age_under_k` against the request's `refDate`. The wallet MUST refuse a range
or comparison predicate on the birth-date attribute with an explicit date
bound, and MUST refuse a `refDate` that differs from its clock (server-offset
corrected, app-architecture) by more than the declared deployment tolerance
(Spec §10.1, §10.8).

#### Scenario: Far-off reference date refused

- **WHEN** an RP sends `age_over_18` with a `refDate` further from the
  corrected clock than the declared tolerance
- **THEN** the wallet refuses before consent with a named reason and builds
  no proof.

#### Scenario: Date-bound range predicate refused

- **WHEN** an RP asks for a G.R4 range or comparison predicate on the
  birth-date attribute with an explicit date bound (for example
  `birthdate ≤ 1990-06-15`)
- **THEN** the wallet refuses it with a named reason, whatever `refDate` the
  request carries.

### Requirement: Admissible reference-date policy

Per `pid` and attribute, every date predicate in one window SHALL use one
`refDate`: the wallet records the first `refDate` requested in the window,
whether or not a proof was delivered, as a local record and never an
RP-facing denial identifier (§15.8), and MUST refuse a later request in that
window with a different `refDate`. The tolerance and window length are
declared deployment parameters; the window MUST be at least twice the
tolerance (Spec §10.1, §10.8).

#### Scenario: Second refDate refused even after a failed proof

- **WHEN** an RP asks for `age_over_18` under a `pid`, the proof fails or the
  holder declines, and the RP asks again in the same window with a different
  `refDate`
- **THEN** the wallet refuses the second request; the recorded `refDate`
  stays on the device, is never sent to the RP, and is dropped when the
  window ends.

#### Scenario: Thresholds vary against one refDate

- **WHEN** an RP asks for `age_over_18` and then `age_over_21` under the same
  `pid` with the same `refDate` in one window
- **THEN** the wallet allows both.

#### Scenario: Residual disclosure is the integer-year bracket

- **WHEN** an RP uses every request this policy allows, window after window
- **THEN** within a window it learns at most the holder's integer-year age
  bracket at that `refDate`, and across windows the `refDate` moves only with
  real time, because each window's `refDate` must lie within the tolerance of
  the wallet's clock.

### Requirement: State freshness at proving time

The prover SHALL include membership witnesses only against accumulator states
whose authenticated wall-clock age is within the deployment's stated bound, and
the verifier rejects holder-selected historical states; each manager re-signs
current state on a cadence shorter than the bound even when unchanged (Spec G.R5).

#### Scenario: Stale witness refused locally

- **WHEN** the cached registry witness is older than the bound
- **THEN** the wallet refreshes from batch data (spec 6) before proving rather
  than emitting a proof that will fail verifier policy (`E_STATE_STALE`).

### Requirement: Device clause details (G.R6)

The device clause SHALL prove: possession of a `device-auth` credential;
equality of its hidden `holderBinding` with the identity credential's;
membership of `deviceSerial` in the current device allowlist; validity at
verifier time as a G.R4 range statement; and knowledge of `d` with
Fiat-Shamir bound to the session tag input
(`bsv-device-presentation-v1` tuple). `D` and the device serial are never shown;
the updater, not the holder, set `holderBinding` at device issuance (Spec §10.3(g), G.R6).

#### Scenario: Device deleted by DID update

- **WHEN** a DID update deleted device serials and re-issued only some devices
- **THEN** an excluded device's next presentation fails membership within the
  verifier freshness window, and its UI explains re-enrolment (spec 12).

### Requirement: Issuer visibility disclosure

Until an issuer-hiding construction is pinned (G.7), a BBS presentation reveals
its issuer key; the wallet's consent UI MUST state this bound on anonymity, and
a deployment MUST document the anonymity sets created by proof-suite and
public-policy choices (Spec §13.4, §10.3).

#### Scenario: Anonymity note

- **WHEN** the holder reviews an advanced "what the verifier learns" panel
- **THEN** issuer key visibility and per-RP `pid` stability are named as the
  known links, and proof bytes are marked non-identifying.

### Requirement: Mode taxonomy and Phase-0 fallbacks

Every presentation request declares each mode **required, optional, or
unsupported**, and behaviour differs:

- a request **requiring** `zk-unlinkable` against a Phase-0 build ends with
  `E_PHASE_UNSUPPORTED` and **zero bytes presented** — there is no automatic
  linkable substitution;
- a request **accepting either** mode MAY be served by a declared linkable
  fallback — SD-JWT selective disclosure, mdoc, BRC-52 keyring — shown on the
  consent sheet as linkable, with the actual mode recorded in session and
  receipt;
- BBS possession **without** G.R1 fresh randomization, if built during Phase-1
  bring-up, is labelled `bbs-verbatim`, MUST NOT be offered as unlinkable, and
  counts only toward research metrics: the Phase-1 flag requires the
  randomized construction, the verbatim mode can never qualify (G.R1
  reconciliation).

A verifier policy of "unlinkability required" (Spec §10) is therefore
unimpossible to satisfy wrongly: either the Phase-1 prover runs, or nothing
leaves (Spec §13.2, §14.2–14.3).

#### Scenario: Required-only request terminates

- **WHEN** an RP requires `zk-unlinkable` and Phase-1 is off
- **THEN** the flow ends with `E_PHASE_UNSUPPORTED`, the holder is told private
  verifiable presentation is not yet available, and no fallback occurs even if
  the holder might accept one — a linkable alternative is re-offered only after
  the RP declares acceptance of it.

#### Scenario: Fallback chosen consciously

- **WHEN** a verifier accepts either mode and Phase-1 is off
- **THEN** the consent sheet names the fallback as linkable across presentations,
  and the handshake capability declaration matches the actual mode used.

### Requirement: In-app verification

The wallet SHALL verify: received credential signatures (BBS under issuer key;
ES256K VC-JOSE-COSE for secp256k1-secured VCs; DSC→CSCA evidence chains for
self-issued Tier-1 VCs), quorum-signed accumulator state envelopes against the
declared updater set, and DID status via resolution (control paths only) before
accepting any of them into the store (Spec §11.3, §7.6, G.R5).

#### Scenario: Bad envelope quorum

- **WHEN** a state envelope carries fewer valid quorum signatures than policy
- **THEN** the state is rejected, witnesses against it are dropped, and the
  error surfaces as `E_STATE_STALE`-class guidance.

### Requirement: Proof pipeline instrumentation

Every proof build/verify SHALL record duration, peak memory, proof byte size,
statement composition, and device class to local metrics (scrubbed per spec 1),
feeding the §13.8 benchmark corpus; cold and warm runs are distinguished.

#### Scenario: Benchmark corpus grows

- **WHEN** beta builds complete enrolments and presentations
- **THEN** per-device-class distributions of proof size/time/memory accumulate
  in the exportable metrics store for the §21/§23 gates.
