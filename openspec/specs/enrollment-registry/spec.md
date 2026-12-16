# enrollment-registry Specification

## Purpose

The client half of the Tier-1 enrolment registry (Spec §11.3, §12, Appendix F):
run the enrolment session, build the F.2 statement and blind BBS commitment,
submit to the registry without leaking passport data, track the per-tag state
machine, receive blind-signed `tier1-registry` credentials and transition
receipts, and keep accumulator witnesses fresh (F.7).

## Enrolment session (two stages: offline evidence, then live challenge)

```mermaid
sequenceDiagram
  autonumber
  participant W as Wallet
  participant R as Registry (multi-party)
  participant CH as BSV chain
  Note over W: Stage 1 — offline (chip required, network not)
  W->>W: authenticated chip read (spec 5) → raw evidence handle
  W->>W: compute n, tag · assemble blind-BBS commitment<br/>to (s, n, holderBinding, attrs) + G.R8 equality data
  Note over W,R: Stage 2 — live (chip present for fresh AA)
  W->>R: POST /challenge {operation, domain, epoch, commitmentDigest}
  R-->>W: fresh single-use challenge C (bound: op, domain/epoch,<br/>incumbent, successor, commitmentDigest, wallet session)
  W->>W: fresh AA signature over C's chip-challenge encoding (spec 5)<br/>— AA is challenge-specific, never reused from stage 1
  W->>W: complete F.2(a)-(f) SNARK proof over BLS12-381 scalar field (on-device)
  W->>R: submit {proof, blind commitment, tag, metadata}
  Note over R: operators verify proof + commitment link (G.R8),<br/>enforce one pending/active per tag — execution only, no origination
  R-->>W: pending → active: blind-signed tier1-registry credential (G.R8)
  opt superseded / replaced
    R-->>W: transition-receipt credential (G.R7), privately delivered
  end
  R->>CH: registry publishes checkpoint - accumulator envelope + log head
  W->>R: poll witness batch updates (anonymous transport, batched — F.7)
```

Stage ordering is normative: the blind commitment exists **before** the
challenge is requested, so the challenge can bind its digest; the fresh AA
signature exists **after** the challenge arrives, because it signs the
challenge. "Offline" covers stage 1 only (spec 5's evidence boundary), never
the AA step.

## Registry record states (client-visible projection of App. F.1/F.3)

`unregistered → pending → active`; terminal: `superseded`, `evicted`,
`expired`, `revoked`; `revoked → pending` on authorised re-registration. At
most one `pending`-or-`active` record per tag. `Replace` and `EvictAndInstall`
retire the old record **atomically with** installing the successor — the tag is
never left empty by supersession or eviction.

## Requirements

### Requirement: On-device enrolment proofing

The app SHALL generate the F.2 enrolment proof entirely on-device — passive-auth
chain under the pinned algorithm/time policy, AA response verification
wherever the assurance profile requires AA, `n`/`tag` derivation, commitment
consistency with `holderBinding` tied to the active DID and current controller
authorization, and record binding — and MUST NOT use remote/server proving for
Tier-1 enrolment (Spec §13.8, F.2, G.R8).

#### Scenario: Remote proving is refused

- **WHEN** an integration offers to complete the enrolment proof on a server
- **THEN** the wallet refuses for Tier-1 (a raw-material-exported proving
  path is a different, labelled assurance class and cannot claim the F.2
  profile), whatever the completion matrix row in use.

### Requirement: Assurance-profile completion matrix

Enrolment profiles SHALL have explicitly distinct completion conditions; a
profile's offline reach is normative and no scenario may require the same
input to both complete and wait (Spec F.2):

| Profile | Last achievable offline state | Needed to advance | Assurance issued | Failure result |
|---|---|---|---|---|
| `local-only` (authenticity read) | verified local verdict record + parsed evidence (persisted); `n`/`tag` additionally when the pinned `H_n` circuit bundle is present | nothing — no submission occurs; **completes on the pinned reader with no handle and no circuit bundle** | none stored remotely | verdict `failed`/`unavailable` per group states |
| `passive-only` registration | stage-1 evidence + `tag` + blind commitment built (needs the circuit bundle for `tag`) | connectivity for challenge round-trip + submission (**no** fresh chip AA; challenge refresh needs **no** passport for this profile) | `chipFreshness: none`, `uniqueness: none` (deterministic tag dedupe only), and only where the verifier accepts this profile | `E_EVIDENCE_STALE` if stage-1 evidence aged out; refusal if verifier demands AA |
| `aa-backed` registration | stage-1 evidence + blind commitment built (NOT the finished proof) | connectivity for challenge, **passport present** for fresh AA over the challenge | full F.2 freshness + uniqueness | expired challenge ⇒ new chip signature required (`E_CHALLENGE_EXPIRED`), never a re-used AA |

#### Scenario: Local read completes with no circuit bundle

- **WHEN** the `local-only` profile runs on the pinned reader while the
  Phase-1 handle extension and the `H_n` circuit bundle are both absent
- **THEN** the read finishes with a persisted verified verdict record and
  honest labels (`n`/`tag` absent, so no uniqueness claim is offered), and
  no step waits on an extension this profile does not need.

#### Scenario: Passive-only challenge expiry needs no passport

- **WHEN** a `passive-only` enrolment's challenge expires with the passport
  at home
- **THEN** the wallet refreshes the challenge over connectivity alone and
  submits the still-valid stage-1 commitment — the fresh-chip requirement is
  never applied to this profile (its assurance already says
  `chipFreshness: none`).

#### Scenario: Three profiles, networking off at the same point

- **WHEN** each profile runs with networking disabled immediately after the
  offline NFC read completes
- **THEN** `local-only` finishes with persisted evidence and no submission;
  `aa-backed` stops holding evidence + commitment (no complete proof claimed)
  and resumes with challenge + fresh AA when connectivity and the passport
  return; `passive-only` queues its commitment and completes its round-trip
  on reconnect with no passport present — and no profile reports an assurance
  level above its row.

#### Scenario: Airplane-mode enrolment prep (aa-backed)

- **WHEN** the holder completes camera + NFC reads offline under the
  `aa-backed` profile
- **THEN** stage-1 evidence and the blind commitment are built offline, the
  challenge round-trip and fresh AA are pending (not built), and only the
  final submission follows the challenge step (this scenario is the
  completion matrix's `aa-backed` row — the proof itself is NOT offline-
  complete).

### Requirement: Challenge binding follows real input order

The app SHALL construct the blind-BBS commitment before requesting the
enrolment challenge, request a challenge bound (directly or by digest) to that
commitment, the operation, registry/domain/epoch, incumbent record and
proposed successor where applicable, and the wallet session, and only then
obtain the fresh Active Authentication signature over the challenge's specified
encoding (F.2(f)). Static authenticated document evidence (SOD/DG chain,
`n`, `tag`, commitment material) MAY be reused across challenge refreshes;
challenge-specific AA MUST NOT be — reissuing a challenge under an
**AA-requiring profile** requires a fresh chip session with the passport
present. This fresh-chip rule applies only where the profile's assurance
includes AA: a `passive-only` registration refreshes its challenge with
connectivity alone (its own matrix row governs).

#### Scenario: Offline stage 1, live stage 2

- **WHEN** the holder completes camera + NFC reads offline under the
  `aa-backed` profile of the completion matrix
- **THEN** the commitment and proof **witness material** (not the final
  proof) are built offline; the challenge round-trip needs connectivity and
  fresh AA needs the passport on the device; the final proof is assembled
  only after the AA signature over the live challenge exists.

#### Scenario: AA-backed challenge expiry without the passport

- **WHEN** an **AA-backed** profile's challenge expires while the passport is
  out of reach
- **THEN** the app reuses the stage-1 evidence, requests a new challenge, and
  prompts for a fresh chip read for the new AA — it never re-uses the old AA
  signature under the new challenge (a `passive-only` session instead
  completes with connectivity alone — scenario "Passive-only challenge
  expiry needs no passport"; both profiles are exercised with the passport
  absent and stage-1 evidence age held constant, so the two outcomes never
  collide on the same input).

#### Scenario: Submit succeeded, reply lost

- **WHEN** the submission committed at the registry but the response is lost
- **THEN** the wallet recovers state by polling the operation by session id,
  completes credential receipt on the same record, and never submits a second
  registration for the same commitment.

### Requirement: Passport-data minimality and the raw-`n` boundary

Enrolment submission SHALL carry the proof, the blind commitment, the uniqueness
`tag`, and assurance metadata only. Raw `n` is **never transmitted** — it
travels solely as a hidden message inside the blind commitment. Raw DG
contents, MRZ text, SOD bytes, `s`, and the root DID string MUST NOT leave the
device; `holderBinding` is the only DID-derived value submitted (Spec §11.3,
F.2(d)). Permitted observations per role are normative:

| Party | May observe |
|---|---|
| Registry (pre-activation) | proof bytes, blind commitment, `tag`, assurance metadata, challenge/session ids |
| Registry record (stored) | `tag`, opaque record hashes, commitment envelope, metadata — **not** raw `n` |
| Operators/auditors | the above under access control while evidence is retained (F.5) |
| Any RP | nothing from this flow |

#### Scenario: Synthetic n leaves nothing raw

- **WHEN** a synthetic known `n` is enrolled against a test registry
- **THEN** the serialized submission and the persisted registry record contain
  the expected `tag` and no occurrence of raw `n` (or its standard encodings)
  in any clear field, while the duplicate-tag check still fires on a second
  enrolment of the same document.

#### Scenario: Eviction is a different flow

- **WHEN** a Tier-2/3 accountable issuer evicts this registration (F.3)
- **THEN** that flow's separate disclosure set (issuer chip read, tag, evidence
  reference) is exercised by its own tests — this table governs holder
  self-enrolment only.

### Requirement: Registration correlation hygiene

The app SHALL mitigate registration-time linkage (timing/funding of the
registration transaction, Spec §12) by submitting within batched anchoring
windows, applying randomized submission delay within the challenge TTL, and
using the deployment's third-party broadcast path where configured.

#### Scenario: Delayed batch submit

- **WHEN** enrolment completes at 10:00:03 and batching is enabled
- **THEN** submission occurs at a randomized offset inside the window and the
  UI sets holder expectation ("enrolment queued, up to N minutes").

### Requirement: Failure-path handling

The app SHALL implement the automatic `pending → unregistered` outcomes (proof
invalid, challenge expired, tag collision with an existing pending/active
record) with distinct messaging: collision means someone already enrolled this
document — present the holder the contested-registration path (accountable
Tier-2/3 proofing to evict, Spec §12/F.6) and never imply their account was
banned (Spec F.3).

#### Scenario: Stolen passport already enrolled

- **WHEN** the registry rejects with a tag collision
- **THEN** the holder is told the document has an existing registration and is
  offered Tier-2/3 proofing guidance; no passport data is re-sent automatically.

### Requirement: Credential receipt and validation

On activation the app SHALL verify the received `tier1-registry` credential's
structure against the pinned G.2 layout (type header, message count, generators)
and its registry status metadata (expiry, AA capability, `chipFreshness`) before
storing, and MUST store it only in the encrypted credential store (spec 7).

#### Scenario: Malformed issuance

- **WHEN** the blind-signed credential fails G.2 structural validation
- **THEN** the app refuses storage, reports `E_PROOF_INVALID` against the
  registry epoch, and retries issuance with the same proof session where allowed.

### Requirement: Witness maintenance

The wallet SHALL keep registry accumulator membership witnesses fresh by
fetching published batch updates — requesting batches rather than its single
witness, using anonymous transport where offered — and MUST track the accepted
state's authenticated wall-clock age, refreshing before the verifier freshness
bound (Spec F.7, G.R5).

#### Scenario: Post-transition staleness

- **WHEN** any registry transition commits (including unrelated ones)
- **THEN** cached witnesses are marked stale and refreshed from batch data
  before the next Phase-1 presentation, and the wallet never presents a witness
  older than the stated bound.

### Requirement: Transition receipt custody

Privately delivered `transition-receipt` credentials (G.R7) SHALL be retained
for the published handover period with their checkpoint references, and the app
MUST surface to the holder when a receipt needed for account handover is
missing or expired (Spec F.4, §8.10).

#### Scenario: Missing receipt blocks handover

- **WHEN** the holder attempts `s`-migration handover without a valid receipt
- **THEN** the app explains that handover is unavailable and points to RP
  account-recovery instead of presenting a doomed proof.

### Requirement: OPEN — Registry/issuer split and eviction install path

The registry/issuer credential split and the G.2 eviction install path,
including the issuer-signed (`tag`, evidence reference) binding, are open
(G.7) and need review with G.R2. Until they are pinned with vectors, the
wallet MUST mark `EvictAndInstall` handling unavailable for interoperable use
(Spec G.2, G.7).

#### Scenario: Eviction path not claimed before the pin

- **WHEN** a build ships before the split and the eviction install path are
  pinned
- **THEN** the capability declaration marks `EvictAndInstall` handling
  unavailable for interoperable use.
