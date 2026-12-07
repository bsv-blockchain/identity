# consent-and-privacy Specification

## Purpose

The holder-facing contract for every disclosure: explicit per-disclosure
approval with the RP's identity and accreditation on screen, least-disclosure
defaults, ISO/IEC TS 27560-style consent receipts recording holder approval
**separately from** the RP's lawful basis, withdrawal handling, and the
biometric rules that keep on-device face checks on the device (Spec §15, C.5).

## Consent sheet contract

```mermaid
flowchart LR
  REQ["Verified request<br/>(spec 8/9)"] --> SHEET{Consent sheet}
  SHEET --- ID["Who: RP identity + accreditation<br/>(sector-scope declaration if any)"]
  SHEET --- WHAT["What: exact predicates / attributes,<br/>encoding + mode (linkable? issuer visible?)"]
  SHEET --- WHY["Why: stated purpose · retention period"]
  SHEET --- LIMITS["Known links: BSV-native flow - this RP sees your pid again; native-claim flow - no pid ships; issuer key visible until issuer-hiding ships"]
  SHEET -->|Approve| DISC["Persist approved disclosure intent (pre-send)\nthen disclose → C.5 receipt\n(may hash-anchor)"]
  SHEET -->|Decline| NONE["No holder-derived bytes out · OID4VP: the access_denied error response only · E_CONSENT_DECLINED"]
```

## Requirements

### Requirement: Crash-consistent disclosure history

The wallet SHALL persist the approved disclosure **before sending** — an
intent record with request identifier, digest of the exact outbound bytes,
disclosed-field list, and state `approved-persisted → sent → delivered-
confirmed | outcome-unknown` — so that an OS kill between the RP receiving
the presentation and the wallet recording anything cannot leave the holder
with no local trace of what left the device. `outcome-unknown` is a named
state distinct from refusal and from delivered; on restart the wallet
resolves it by receipt completion (status/answer query where the transport
offers one) or marks it unsubstantiated in history, and MUST NOT re-send a
presentation under an already-consumed nonce as if nothing had happened.
The C.5 receipt is finalized post-hoc against the persisted intent
(review, round 2).

#### Scenario: Killed after remote receipt, before local write

- **WHEN** the app is terminated immediately after the RP accepts the
  presentation and before any further local step runs
- **THEN** the persisted intent (with byte digest and field list) survives,
  history shows the disclosure as `outcome-unknown` pending resolution, a
  restart does not replay the consumed-nonce presentation, and the resolved
  or unsubstantiated outcome — not silence — is what the holder sees.

### Requirement: Per-disclosure explicit approval

Every disclosure SHALL be approved by the holder in-context, defaulting to the
least disclosure that satisfies the request, with the ability to decline
without penalty; there are no standing blanket approvals for predicate or
attribute disclosures (Spec §15.1, §14.3, P1).

#### Scenario: Predicates pre-selected

- **WHEN** a request can be satisfied with `age_over_18` or with `birthdate`
- **THEN** the sheet pre-selects the predicate, shows the attribute as an
  optional widening, and the disclosed set equals what was displayed.

### Requirement: RP identity, accreditation, and purpose before holder-data disclosure

Per-consent network exchanges are enumerated: fetching the RP's own signed
request object, and resolving/verifying the RP's identity and accreditation,
MAY precede consent (they carry no holder data). The rule is request-scoped:
for any given request, no holder-derived byte — including the `Q_RP` an
initiator-side BRC `initialRequest` carries as `identityKey` — may leave the
device before the holder approved **that** request; once approved, the first
holder-derived outbound MAY be the handshake `initialRequest` itself and need
not wait for the credential payload. The sheet MUST show, before any such
outbound: the authenticated RP identity, its accreditation status (Trusted
List / accredited-issuer reference where resolvable), the requested
predicates/attributes, the stated purpose, and any retention period supplied.
A declined OID4VP request MUST be answered with the protocol's error response
(`error=access_denied`) to the verifier, which carries no holder-derived byte
(Spec §14.5, §15.1).

#### Scenario: Declined QR flow discloses nothing

- **WHEN** a cross-device QR OID4VP flow is declined at the sheet
- **THEN** a capture of the session shows only request-object fetches, RP
  identity verification and the required OID4VP error response
  (`access_denied`) to the verifier, with zero holder-derived bytes outbound
  (tested); a capture without that error response fails the test.

#### Scenario: EU-only verifier is representable in a receipt

- **WHEN** an EU verifier authenticated solely by its registered client
  identity and access certificate (no `did:bsv`) completes a consented
  exchange
- **THEN** a conformant C.5 receipt is issued using the registered-client
  controller form, and no field forces a fabricated DID (spec 9, C.5).

#### Scenario: Broader-than-purpose warning

- **WHEN** the request includes an attribute unrelated to the stated purpose
- **THEN** the sheet flags it (and the wallet MAY refuse it per deployment
  policy), citing the mismatch (Spec §15.2).

### Requirement: Consent receipt structure

Each approved disclosure SHALL produce a receipt following C.5 (ISO/IEC TS
27560:2023 schema with DPV field semantics): parties (controller = **typed
identifier per trust scheme** — a `did:bsv` URI for BSV-native RPs, or a
registered client id + access-certificate reference for EU RPs authenticated
by registration rather than by DID; plus name + accreditation; principal =
`pid` **only**), purposes, disclosed list,
`holderApproval`, `legalBasis` (six GDPR bases), `article9Condition`,
`processing`, `retention`, `rightsAndExceptions`, `collectionMethod`
(`oid4vp | brc-103`), and status; holder approval and the RP's lawful basis are
recorded separately and MUST NOT be conflated (Spec §15.1, C.5).

#### Scenario: No root identity in receipts

- **WHEN** receipts are listed in Settings → Privacy
- **THEN** the principal column shows per-RP pseudonyms and no view or export
  contains the root DID.

### Requirement: Receipt anchoring

A receipt MAY be hash-anchored on-chain for non-repudiation; when it is, the
anchored object SHALL be a salted commitment to the receipt and MUST NOT
contain or disclose the receipt's contents (Spec §15.1, P12).

#### Scenario: Anchor carries nothing readable

- **WHEN** a receipt is anchored
- **THEN** the on-chain artifact is a high-entropy salted commitment and the
  preimage stays in the holder's encrypted store.

### Requirement: Withdrawal semantics

Withdrawal of consent SHALL set `status.state = withdrawn`, trigger RP
deletion obligations *where consent was the lawful basis and no Article 17(3)
exception or statutory retention applies*, and update the corresponding
credential/grant status so the withdrawal is verifiable; where §10.10 AML
retention applies, the receipt's `legalHold` note governs and the UI states the
limit rather than promising unavailable erasure (Spec §15.3).

#### Scenario: AML override shown

- **WHEN** the holder withdraws consent on an AML-obliged relationship
- **THEN** the sheet states that new voluntary uses stop but the record is
  retained for the statutory window (typically five years past relationship end).

### Requirement: Biometric containment

Any Tier-1 on-device liveness/face check SHALL run entirely on-device with no
biometric data leaving it, document an Article 6 basis plus Article 9(2)
condition (ordinarily explicit consent) in the deployment's DPIA artifacts, and
be represented as self-asserted, never proofing; the app MUST NOT perform or
upload 1:N biometric identification or categorise by sensitive traits
(Spec §15.2; the `expo-nfc-passport-reader` example's liveness/face-match demo
pattern is the reference implementation and inherits the same limits).

#### Scenario: Face check optional

- **WHEN** the holder declines the selfie check
- **THEN** Tier-1 enrolment proceeds (its assurance text unchanged), and no
  DG2 image or template was transmitted.

### Requirement: Data-subject-rights interfaces assigned

The app SHALL expose holder-facing rights entry points — access to disclosed-data
history (receipts), withdrawal, portability export of the holder's own store,
and a channel to reach each actor's rights interface — and authenticate rights
requests via a scope-limited proof of control rather than exposing the root DID
(Spec §15.7, §7.7).

#### Scenario: Portability export

- **WHEN** the holder exports their data
- **THEN** the export contains credentials, receipts, and relationship list, is
  encrypted to the holder's chosen destination, and contains no `n`-derived value.

### Requirement: Age-assurance minimisation

For age-verification flows the app MUST NOT create or retain a persistent
underage-status or denial identifier, and failed/underage presentations retain
no surplus data beyond what the deployment's age profile declares (Spec §15.8).

#### Scenario: Under 18 attempt

- **WHEN** an over-18 predicate proof fails locally (attribute too young)
- **THEN** no RP-facing record is created, the local log holds an unpaired
  event, and the next attempt uses a fresh transcript.

### Requirement: Withdrawal is an operation with delivery state

Withdrawing consent SHALL be modelled as a durable local operation with
delivery state — `recorded → pending-delivery → acknowledged(RP) |
delivery-failed(retrying)` — not a local receipt edit: the receipt update is
recorded atomically at withdrawal approval, delivery to each affected RP /
custodian is retried **idempotently** (operation id, monotonically increasing
revision), and holder history reports exactly what the wallet can substantiate
("recorded 14:02, delivered+acknowledged by Acme 14:03", or "delivery pending
— Acme offline"). An offline RP's acknowledgment MAY arrive later; the wallet
MUST NOT present undelivered withdrawal as complete (review finding 16).

#### Scenario: Disconnect after remote receipt, before local ack

- **WHEN** the RP processes the withdrawal but the acknowledgment is lost
- **THEN** the idempotent retry (same operation id) converges without
  double-counting, and the state resolves to acknowledged.

#### Scenario: Undelivered withdrawal is honest

- **WHEN** the holder views history while delivery is still pending
- **THEN** the entry distinguishes recorded / pending / acknowledged and
  surfaces a retry action, never claiming completion.
