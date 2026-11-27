# did-bsv Specification

## Purpose

The app's control and recovery anchor: create and manage the holder's `did:bsv`
exactly as the published **`did:bsv` method v1.0 (release candidate)** requires
— [spec site](https://did-bsv.bsvb.net/spec/did-bsv/), source
[`bsv-blockchain/did-bsv`](https://github.com/bsv-blockchain/did-bsv),
`spec/did-bsv.md`, pinned for this project at that repository's
2026-11 revision — and add the unified identity profile on top (whitepaper §7,
Appendix B; method §8.3 acknowledges the profile as additive: "Nothing in that
profile changes how a transaction is read"). Conformance evidence anchors to
the companion repository's mainnet `vectors/` and conformance tests.

The wallet is a **producer** (it builds and signs DID transactions) and a
**resolver client**. Where this file cites "method §N" it means the method
spec; "Spec" remains the whitepaper.

## DID transaction chain (method v1.0 RC)

```mermaid
stateDiagram-v2
  [*] --> Issued: issuance tx — OP_2 kS kC OP_2 CHECKMULTISIG<br/>OP_RETURN "BSVDID" identityCode OP_1<br/>txid becomes the method-specific id
  Issued --> Documented: document tx (spends issuance out-0, BOTH signatures)<br/>OP_1 kS kC OP_2 CHECKMULTISIG<br/>OP_RETURN "BSVDID" identityCode documentJson
  Documented --> Funding: funding tx — either key alone (1-of-2)<br/>OP_2 ... OP_2 kind indicator
  Funding --> Documented: document tx (BOTH signatures)<br/>rotates keys / updates document\nversionId = document txid
  Documented --> Deactivated: revocation tx — either key alone<br/>OP_FALSE OP_RETURN "BSVDID" identityCode OP_3\nzero-sat, provably unspendable
  Documented --> Frozen: non-conforming spend (e.g. document tx\nspending a document output directly)\nresolver reports invalidDidData reason directUpdate
  Frozen --> [*]: remedy - deactivate-style successor DID (DID unchanged by updates, only the document changes)
  Deactivated --> [*]: successor-DID escape hatch (Spec §7.3)
```

## Requirements

### Requirement: Identifier syntax and network discipline

The app SHALL emit `did:bsv:` + 64 lowercase hex characters (the issuance
txid, conventional displayed order); its resolver client MUST reject uppercase
hex, wrong lengths, and DID paths (method §1). The wallet operates on BSV
mainnet; test-network issuances are development-only and MUST be labeled as not
`did:bsv` in the production sense (method §2). The app MUST treat the DID as a
pseudonymous control anchor and put no personal data in any document (method
§4/§10, Spec §7.7).

#### Scenario: Uppercase rejected

- **WHEN** a pasted DID contains an uppercase hex digit
- **THEN** the client returns `invalidDid` without consulting a chain source.

### Requirement: Transaction kinds and payloads

DID transactions SHALL follow method §3 exactly: output 0 carries
`OP_m <subjectKey> <controllerKey> OP_2 OP_CHECKMULTISIG OP_RETURN <"BSVDID">
<identityCode> <kind-or-document>` with kind indicators `OP_1` issuance
(2-of-2), none/document document (1-of-2), `OP_2` funding (2-of-2), `OP_3`
revocation under leading `OP_FALSE` (zero satoshis); keys are 33-byte
compressed secp256k1 points, subject first; the identity code is present in
every chain transaction, constant within a chain, and identifies the
controller deployment; minimal push encoding is mandatory and the wallet's
identity code MUST be unique to the deployment (convention — no registry).

#### Scenario: Payload ordering per transaction kind

- **WHEN** an ISSUANCE and a DOCUMENT transaction are each built
- **THEN** both carry the multisig prefix before `OP_RETURN` (method §9: a
  resolver MUST NOT accept a document output lacking it); extra pushes after
  the kind indicator are specified and ignorable for ISSUANCE (§3.1) only —
  a document transaction (§3.2) has NO kind indicator: its third payload
  push is the UTF-8 JSON itself, and anything beyond the specified pushes is
  a build error, not ignorable filler.

### Requirement: Signing rules

DID spends SHALL use the BIP143-style preimage with `SIGHASH_ALL |
SIGHASH_FORKID` (`0x41`) appended to each DER signature; the scriptCode is the
**entire** locking script including `OP_RETURN` and all pushes (truncating at
`OP_RETURN` yields non-verifying signatures); the signed digest is the double
SHA-256 of the preimage, and because the BSV TypeScript SDK's signing primitive
applies one SHA-256 itself the wallet MUST hand it the single SHA-256;
`OP_CHECKMULTISIG` unlocking is `OP_0` then signatures in key order (subject
first, controller second), one signature for 1-of-2 spends (method §3.5).

#### Scenario: scriptCode truncation caught in CI

- **WHEN** a unit test spends with the scriptCode truncated at `OP_RETURN`
- **THEN** verification fails, matching the companion repository's
  `spendDigest` conformance test on the pinned mainnet vector.

### Requirement: Create is two transactions and idempotent-recoverable

Creation SHALL persist the **fully signed issuance transaction bytes and the
locally derived txid before first submission**, then broadcast, await the
reply, then sign the first document spending it with both signatures; the
two cannot be atomic. If the document spend fails, the wallet MUST NOT issue
again — the issuance output remains unspent and the document may be
published against it later (method §5.1). Self-sovereign mode MAY name one
key in both slots and sign twice with it (method §5.1).

#### Scenario: Document publish fails after issuance

- **WHEN** broadcasting the first document transaction fails (fee, connectivity)
- **THEN** retry reuses the same issuance txid; no second issuance occurs and
  the DID string never changes.

#### Scenario: First-issuance reply lost after broadcast

- **WHEN** the wallet broadcasts the issuance transaction and the **first**
  reply (txid/confirmation) is lost, then the wallet restarts
- **THEN** because the signed issuance bytes and the locally derived txid
  were persisted **before** first submission, reconciliation confirms
  exactly one issuance on chain and the original DID string is recovered
  unchanged — no second issuance is broadcast (this first-reply boundary is
  distinct from the round-2 case, which loses the *document* broadcast; both
  are covered).

### Requirement: Update mechanics — funding then document, no direct updates

Every document update, including key rotation and device method changes, SHALL
be a funding transaction (spend of the current document's 1-of-2 output by
either keyholder) followed by a document transaction spending the funding
output with BOTH signatures; a document transaction spending a document output
directly is NOT an update — it freezes the DID and conforming resolvers report
`invalidDidData` with reason `directUpdate` (method §5.3). Rotation is
authorized by the outgoing keys; superseded versions stay readable with their
block times; `versionId` is the document transaction's txid (method §5.3).

#### Scenario: Direct update refused by construction

- **WHEN** the producer layer is asked to build a document transaction whose
  input 0 spends a document output
- **THEN** it refuses locally and produces the funding+document pair instead.

### Requirement: Funding-interruption state machine

Because funding consumes the tip **document** output and its own output is
2-of-2, the wallet SHALL treat an update as a named interruption state and
its deactivation claim MUST match the output actually available to spend
(method §5.3/§5.4; this is a consequence of v1.1's own transaction table,
not of resolver behavior):

| State | Situation | Deactivation available |
|---|---|---|
| `S0` pre-funding | refusal/abort before funding broadcast | unilateral, via tip document output (unchanged) |
| `S1` funding accepted, reply lost | funding broadcast, confirmation unknown | **unknown** — must resolve S1 by chain lookup before promising anything |
| `S2` funding confirmed, child document fully signed and retained | child bytes carry BOTH required signatures | no direct deactivation of the funding output alone (2-of-2); the wallet MAY unilaterally publish the retained child — its signatures already exist — and once the child confirms, unilateral deactivation resumes against the **new** document's 1-of-2 tip |
| `S3` funding confirmed, child signatures never completed | document output spent, no signed child | tip document output is **gone**; one signer CANNOT spend the 2-of-2 funding output; only gathering both signatures (or the controller completing the successor) recovers forward |

Fully signed child document bytes SHALL be obtained **before** funding
broadcast wherever the controller participates (child-first: produce child →
collect controller signature → broadcast funding), and MUST be persisted
durably the moment they exist. The wallet MUST be able to restart into each
state and take the state-appropriate next action with an honest claim.

#### Scenario: Restart in each interruption state

- **WHEN** the wallet is killed and restarted in each of `S0`–`S3`, and again
  at the extra boundary where the **child-broadcast reply is lost** in `S2`
- **THEN** it re-derives the state from chain + durable local bytes; in `S0`
  it offers unilateral deactivation via the document output; in `S1` it
  reconciles the funding spend by chain lookup before offering anything; in
  `S2` it publishes the retained child and then reconciles the child's
  confirmation the same way before claiming the update completed; in `S3` it
  states that one signature cannot spend the funding output and offers only
  the both-signature path — never promising "spend the tip document output"
  once it is spent, and never promising the funding-output revocation a
  single signer cannot execute.

#### Scenario: Distinct subject and controller spend each state correctly

- **WHEN** a deployment with distinct subject and controller keys is
  exercised through the closure sequence — revoke before funding with one
  signer; lose the funding reply and reconcile; confirm funding with a
  retained child, publish it, lose that reply, reconcile; confirm funding
  with no signed child and attempt a one-signer funding-output spend
- **THEN** the pre-funding revoke succeeds (1-of-2 document output), the
  one-signer funding-output spend is refused locally before signing, the
  retained child publishes and, once confirmed, the **new** document's keys
  govern deactivation, and every intermediate wallet claim matches the
  output actually spendable in that state.

#### Scenario: Protocol limitation recorded

- **WHEN** a deployment mode cannot guarantee child-before-funding signatures
  (controller co-signing latency)
- **THEN** the reachable `S3` loss of the independent-deactivation guarantee
  (Spec §7.3 escape hatch) is recorded as a named protocol decision with the
  mitigation (child-first signing) and the residual risk, not silently
  absorbed (method §9 has no key recovery).

### Requirement: Deactivation is unilateral only from a 1-of-2 tip

Deactivation SHALL be a revocation transaction spending the DID's current
**tip spendable output**, with the tip identified by state: when the
**current confirmed tip IS an unspent document output**, it is 1-of-2 and
either party's single signature suffices — the unilateral guarantee
(Spec §7.3, method §5.4). In every other tip state — issuance output unspent
(no document yet) or funding output unspent (`S3`: an earlier confirmed
document does not count; its output is already spent) — deactivation is NOT
unilateral: both signatures are required for the enabling transaction first
(§3.4 requires revocation to spend a document output). After funding confirms
and before a child document confirms, the only spendable output is the
**2-of-2 funding output**; no single-signer deactivation exists there (state
machine above), and the wallet MUST describe it accordingly. Once the child
confirms, its document output is the new 1-of-2 tip and unilateral
deactivation resumes. Deactivation is permanent, and history stays
resolvable through TWO distinct paths the wallet must not conflate: a
`versionId` query returns THAT historical version's document (with
`deactivated: true` when the chain ended in revocation — method §6 step 6),
while plain unversioned resolution of a deactivated DID returns HTTP 410
carrying the LAST document and revocation metadata (method §7); audits of a
pre-final key MUST use the `versionId` query — the 410 payload is the wrong
document for that purpose (method §6/§7). The
app's escape hatch (uncooperative controller, Spec §7.3) and the lost-keys
case both terminate here: the method provides NO key recovery — a
self-controlled DID whose single key is lost is frozen and cannot even be
revoked (method §9), which is why root backup is a hard precondition for DID
issuance (key-management spec, M-of-N).

#### Scenario: Lost root before issuance

- **WHEN** the holder has not completed a recovery backup
- **THEN** DID issuance is gated behind completing one, with the method §9
  freeze consequence stated in the UI.

### Requirement: Control model 1-of-2 / 2-of-2

Updates (any key rotation included) SHALL require both subject and controller
signatures — in self-sovereign mode the holder satisfies both by signing twice
— while either party may unilaterally fund, and either may unilaterally
deactivate from a state where their single signature suffices (state table in
"Funding-interruption state machine"); there is no unilateral rotation
(method §5.3/§9, Spec B.3).

#### Scenario: Refused co-signature

- **WHEN** a deployment with a distinct controller withholds the update
  signature
- **THEN** the app acts per state: in `S0` it offers unilateral deactivate →
  successor DID → credential re-binding via the 1-of-2 document output; in
  `S2` it publishes the retained child (both signatures already borne) and
  then deactivates the new document 1-of-2 if the holder elects the escape
  hatch; in `S3` it states plainly that recovery is two steps and needs the
  controller for the first: the funding output is the confirmed tip and no
  document has been published since funding, so both signers must publish
  the **next document transaction — input 0 spending the funding output 0**
  (§3.2 governs that document — its input 0 spends the funding output 0;
  §3.4 governs the revocation that follows) under both signatures, and only
  once the new document confirms may revocation spending its output 0
  follow — a single-signer path
  through `S3` does not exist; in every case it states which output is
  spendable, and that RP relationships migrate per the recovery spec —
  DID-only re-binding keeps `s` and therefore each RP's `pid`-keyed account
  after credential refresh; handover applies only when the pseudonym changes.

### Requirement: DID document profile — method conformance

Documents SHALL satisfy method §4: `@context` `https://www.w3.org/ns/did/v1`,
`id` = the DID, ≥1 `verificationMethod`, every method a secp256k1
`JsonWebKey2020` (`kty` `EC`, `crv` `secp256k1`, unpadded base64url `x`/`y`);
the subject key of the output scripts MUST appear among the verification
methods; `authentication` MUST be present and reference ≥1 method;
`controller` names the controlling `did:bsv` where non-self (omitted when
self); `service` entries limited to control/recovery endpoints (Spec B.2); the
per-RP relationship key `Q_RP` is never listed (Spec §7.7).

#### Scenario: Controller cross-check on external DIDs

- **WHEN** the wallet resolves an RP or issuer DID carrying a `controller`
- **THEN** it also resolves that controller and verifies the controller DID's
  subject key equals the controller key in the first document's scripts — the
  method's reference resolver does NOT perform this check, and an unchecked
  `controller` is a producer claim, not a chain fact (method §4/§9).

### Requirement: OPEN — BLS12-381 device methods pending method alignment

The unified profile (Spec B.2) lists, per authorized device, a secp256k1
`JsonWebKey2020` **and** a BLS12-381 G1 device-authorization key (multicodec
`bls12_381-g1-pub`); method v1.0 RC §4 requires ALL verification methods to be
secp256k1 `JsonWebKey2020`. This is a declared profile deviation tracked as
open item G.7 ("DID verification-method type for BLS12-381 G1 keys"): until
pinned (method §4 amendment or profile registration), the wallet MUST mark device
methods built from the builder capability **P0/feature-flag**, publishes only
method-conformant documents to mainnet when the flag is off, and ships
negative resolver vectors anticipating enforcement. A hardware P-256
wrapping/authenticator key never substitutes for either method (Spec B.2).

#### Scenario: Deviation is declared, not silent

- **WHEN** the wallet publishes a document containing a BLS G1 device method
- **THEN** the build capability record names the deviation and its tracking
  item, and `pnpm test:conformance` runs the secp-only strict profile against
  the same document to show the future enforcement delta.

#### Scenario: Research output stays off the production path

- **WHEN** a deployment has not landed the method §4 amendment / registered
  profile that admits BLS device methods to the verifier profiles it targets
- **THEN** BLS device methods MUST NOT be published to production `did:bsv`
  documents at all (research documents on test networks only) — "publish the
  flagged document and hope" is not the exception's behavior — and the
  capability declaration omits device-bound proofs until an advertised
  verifier profile accepts them.

### Requirement: Device method updates couple to the allowlist

Adding/removing a device's methods is an update per the funding+document rule
above: **every** DID update MUST be followed by deletion of that DID's
device serials from the device allowlist and re-issue of `device-auth`
credentials for the devices the new version authorizes (Spec B.4, §10.6,
G.R6). In linkable P0 builds, where the private updater is absent and no
`device-auth` credentials have been issued (task 5.1), the allowlist is
empty and the rule is vacuously satisfied — ordinary device provisioning and
revocation are then pure DID-document method operations and complete without
any re-issue (this is how the P0 flows of `device-management` remain
consistent with the canonical rule rather than excepted from it).

#### Scenario: Revoked device loses future authority

- **WHEN** the holder removes a compromised presenting device via a DID update
- **THEN** its `device-auth` credential is not re-issued, its serial leaves the
  device allowlist, and after the verifier freshness window its presentations
  are rejected **at verifiers that enforce current device authorization**
  (linkable verifiers per their own re-check policy) — while `pid`s it
  computed earlier remain correlatable by that device (warn the holder,
  Spec §8.9).

### Requirement: Resolution follows the method §6 algorithm

The resolver client SHALL read only mined transactions (unconfirmed issuance →
`notFound`), **in full-client mode** verify EVERY chain transaction under SPV
against headers obtained independently of the transaction source (**in
resolver-trusted mode**, verify the resolver's pinned-key signature over its
assertion instead — see the evidence table below; the general requirement
applies per mode, not to both consumers at once), walk output-0 spends
skipping funding transactions, treat a document-after-document as
`invalidDidData`/`directUpdate`, stop at revocation returning the last document
with `deactivated: true`, support `versionId`, and terminate on spend cycles or
over-long chains as `invalidDidData` (method §6).

#### Scenario: Spend-cycle terminates

- **WHEN** a driver reports a spend cycle or a chain beyond the configured walk
  limit
- **THEN** resolution ends with `invalidDidData` (reason `chainCycle` /
  `chainTooLong`) rather than looping.

### Requirement: SPV completeness is a stated dependency — resolver contracts

The client MUST record, per resolution, the driver's identity and its
spend-state source statement (method §6: SPV proves inclusion, not absence of a
later spend; the walk's completeness rests on the spend lookups), require a
wall-clock-fresh tip within the deployment's bound, and treat conflicting or
unavailable current-state evidence as **indeterminate** — an explicit third
result distinct from `active` and `deactivated` — never silently defaulting to
active (review finding 14; Spec §7.6). **Driver substitutability is
mode-scoped:** in resolver-trusted mode any service implementing the method §7
HTTP contract AND whose response-signature key is pinned in deployment trust
settings substitutes, satisfying Spec §7.6's multi-vendor direction; in
full-client mode a substituting driver MUST additionally expose the named
evidence endpoints of the evidence table below this paragraph, and
"implements §7" alone is NOT sufficient. A public indexer (the reference resolver uses WhatsOnChain today)
MUST NOT be the sole trust/availability dependency,
and the BSV-native (overlay/Teranode) driver remains the normative target of
the unified profile (method §8.3).

Two deployment modes exist, and every check below is assigned to exactly one
component per mode. In resolver-trusted mode the client authenticates the
resolver itself (identity key pinned in deployment trust settings, response
signature verified), MUST NOT claim trustless-SPV assurance, and records
which mode produced each resolution.

Evidence ownership is normative, because the method §7 metadata endpoint
alone carries one document, its transaction, and block info — not every
chain transaction's proof, independently obtained headers, or authenticated
current-state evidence:

| Check | Full-client mode | Resolver-trusted mode |
|---|---|---|
| SPV of every chain tx | client verifies; evidence interface is a per-txid proof endpoint + independently obtained headers (named in driver contract) | resolver asserts; client verifies resolver signature |
| Current unspent state | client verifies spend proofs against a fresh tip | resolver asserts, signed, with freshness metadata |
| Trust assumptions | pinned headers source named | resolver key + policy pinned |

Each mode MUST ship **one concrete positive reference response** in the
corpus showing a current-unspent result — fields: queried DID, resolved
`versionId`, tip height/hash used, observation time, expiry, and the
supporting evidence (full-client: per-txid inclusion proofs + tip header +
spend-absence evidence; resolver-trusted: the signed assertion bytes and the
pin they verify under). "Inclusion cannot prove absence of a later spend" is
acknowledged in text but is only closed by these per-mode positive examples;
publishing them is a task-6.7 prerequisite (round 4).

A conforming **metadata-only** §7 response received while no evidence source
is reachable MUST yield `indeterminate` for full-client mode (never
silently downgraded to verified), and driver-contract text MUST state the
named evidence endpoints. Method + vectors pinning: the companion
`bsv-blockchain/did-bsv` suite is consumed at an **immutable recorded
revision** (commit id + per-file SHA-256 manifest in
`test/vectors/did-bsv/MANIFEST.json`); until pinned and retrievable, the
suite reports *not-pinned*, which is not green (review, round-2 doc check).

#### Scenario: Valid inclusion, insufficient tip evidence

- **WHEN** a driver supplies a fully SPV-valid historical chain but cannot
  substantiate that the tip output is still unspent
- **THEN** the client returns `indeterminate` with the freshness metadata, and
  control operations requiring certainty (device add, migration) retry another
  driver before acting.

#### Scenario: Metadata-only response without an evidence source

- **WHEN** full-client mode receives a fully conforming method §7 200
  response but the named per-txid evidence endpoints are unreachable
- **THEN** the resolution is `indeterminate` with reason `evidence-unavailable`
  — presence of valid metadata never impersonates completed SPV — and the
  release record cannot count that resolution as SPV-verified.

### Requirement: HTTP interface contract

Resolver interactions SHALL use `GET /1.0/identifiers/{did}` (percent-encoded
allowed; `versionId` the sole defined query parameter) with `Content-Type
application/did+ld+json`, mapping outcomes to the method §7 table: 200 active;
410 `deactivated` (last document returned); 400 `invalidDid`; 501
`methodNotSupported`; 404 `notFound` (unknown, unconfirmed, issued-without-
document, or `versionId` unseen); 502 `invalidDidData`; 503
`serviceUnavailable`; 500 `internalError`. The client consumes
`didResolutionMetadata.blockHeight` and `reason` codes (`unconfirmed`,
`issuedWithoutDocument`, `notIssuance`, `notDidTransaction`, `unexpectedKind`,
`directUpdate`, `documentNotJson`, `spvFailed`, `chainCycle`, `chainTooLong`)
and `didDocumentMetadata` (`versionId`, `versionTime`, `created`, `updated`,
`deactivated`, `method{transaction_id, transaction_raw, block{...}}`) per
method §7; §7 — not any implementation's output — is the contract (method §8.1).

#### Scenario: 410 still yields keys — the right version's keys

- **WHEN** resolving a deactivated controller DID during an audit of a
  signature made while it was active, possibly under an EARLIER document
  version whose signing key was rotated away before deactivation
- **THEN** the client selects the document version active at signing time —
  via the `versionId` query, or the full-client version walk bounded by
  **transaction ID**, never by claimed time alone (method §7 gives same-block
  versions one block time; only txids separate them) — and verifies against
  THAT version's keys; the 410 last-document payload binds to none of these — the 410's *last* document is
  not assumed to carry every historical signer — and **DID inclusion times
  and `versionTime`/`updated` bound only the key's AUTHORIZATION interval,
  not the signature's own signing time** (round 4): the method verifies keys
  against **current chain state**, and independent time evidence about the
  signed object — a trusted timestamp token, a ledger inclusion proof of the
  payload, or a policy-named equivalent — can only ever **refute** a
  signing-time claim, never certify one, because a timestamp proves the
  object existed *by* that instant (an upper bound) and says nothing about
  when creation began (RFC 3161). Two further precision points from the
  fifth round: the anchor must cover **the signature itself** — a ledger
  inclusion or timestamp over the complete signed object — because an anchor
  over the payload alone dates the content, not the moment the signature
  came to exist over it, and MUST NOT be used to reject; and the check is
  scoped to the verification mode: a **live presentation** verifies against
  current key material, while a **historical audit** verifies against the
  signing version's keys selected above, so a signature validly made under a
  since-rotated key passes the audit path and is never failed for missing a
  key that rotation legitimately removed. Therefore: a signature with no
  independent time evidence at all, only a self-reported date, is
  `validity-indeterminate`; one whose earliest signature-covering anchor is
  provably **before** the key's activation is refused (the key cannot have
  authorized that object's signature); one anchored covering the signature
  inside or after the authorization interval is consistent with valid
  issuance in its verification mode, with the result recorded
  `signingTime: unproven-consistent` — never "temporally proven". Two
  signatures — an older valid one and a later one self-reporting an earlier
  date — are distinguishable **only when some anchor covers the signature on
  the correct side of the interval boundary**: a signature with a
  signature-covering anchor inside the interval versus one whose earliest
  signature-covering anchor postdates key deactivation is told apart; if BOTH
  sides' earliest signature-covering anchors fall after rotation, no
  timestamp can order them, both stay `unproven-consistent`, and the audit
  report must say so rather than inventing a distinction (Spec §7.4).

### Requirement: Resolution caching and lookup privacy

Documents MAY be cached with explicit freshness; a control operation MUST
re-resolve when stale to avoid mis-spending output 0. Because resolution
reveals which DIDs are being checked to the chain-source operator (method §10),
control-path lookups SHOULD go through the deployment's own resolver/chain
source, and telemetry records driver names only — not DID strings (Spec §7.6).

#### Scenario: Stale cache before device add

- **WHEN** the holder adds a device but the cached document exceeds the
  freshness bound
- **THEN** the app re-resolves before signing the funding transaction.

### Requirement: Status independence on the presentation path

DID status SHALL be derivable from the chain alone without contacting the
issuer or a DID manager (Spec §7.5); on the presentation path status is
enforced through the device-allowlist accumulator proof, and the app MUST NOT
resolve or reveal the root DID per presentation (Spec §10.6); direct
resolution remains a control, issuer, and audit operation.

#### Scenario: Verifier never sees the root DID

- **WHEN** 100 presentations complete across 20 RPs
- **THEN** zero bytes of the root DID string or its txids appear in outbound
  presentation payloads.

### Requirement: Linkability hygiene for multiple DIDs

Where a deployment issues more than one DID (personas, successor DIDs), each
MUST use distinct controller keys: two DIDs sharing a controller key or naming
the same `controller` are linkable by any chain reader (method §10).

#### Scenario: Persona rotation stays unlinkable

- **WHEN** the holder creates a persona DID
- **THEN** its issuance uses a fresh controller key and its document omits any
  reference to the first DID.

### Requirement: did:key complementarity

The wallet MAY also expose the BRC-202 `did:key` encoding of a wallet secp256k1
identity key where a reader holds only a transaction and needs no history; it
MUST NOT present `did:key` as a replacement for the root `did:bsv` where
rotation and history matter (method §8.2).

#### Scenario: Same key, two lenses

- **WHEN** a counterparty is handed a BRC-202 `did:key` for a session
- **THEN** the session can verify offline, while long-lived credential
  issuance still binds to the `did:bsv` root.

### Requirement: Method conformance via companion vectors

Resolver-client and producer behaviour SHALL be tested against the companion
repository's pinned mainnet vectors (`vectors/`: syntax, all four output-script
kinds, `spendDigest` signing rules, resolution algorithm plus synthetic
error-chain cases, and the §7 status/metadata table) as a distinct evidence
class in the release record — not against wallet-generated fixtures alone.

#### Scenario: Vector suite run is gated in CI

- **WHEN** the conformance job runs
- **THEN** producer-built transactions resolve correctly through a reference
  resolver that consumes nothing above the method §7 interface — the fixture
  places the produced transactions into a chain-emulation backend BEHIND
  that `GET /1.0/identifiers/…` API, which is how chain evidence reaches it
  without an out-of-band feed — and every §7 error path has a matching
  synthetic vector result.
