# presentation-brc103 Specification

## Purpose

The BSV-native presentation edge: BRC-103 peer-to-peer mutual authentication
and certificate exchange over the isolated per-RP relationship context, with
transcript-bound challenges, on HTTP (BRC-104), WebSocket, and NFC (Spec §8.2,
§14.1–14.6).

## Mutual-auth handshake (wallet view)

```mermaid
sequenceDiagram
  autonumber
  participant RP as Relying party (did:bsv)
  participant W as Wallet (isolated context, identityKey = Q_RP)
  RP->>W: signed pre-handshake request (authRequest): asserted did:bsv id, endpoint, nonce, expiry, requested predicates
  W->>W: verify authRequest signature against a method with the authentication purpose in the resolved did:bsv document
  W->>W: scope_RP = H_tag("bsv-scope-v1", canonical RP did:bsv)   wallet-derived, §14.2
  W->>W: prepare isolated context for scope, identityKey = Q_RP   not yet sent
  W->>RP: consent sheet naming Q_RP and the requested disclosures, then on approval only: BRC-103 initialRequest with identityKey = Q_RP and boundAuthRequest = sha256 of the exact authRequest bytes
  RP->>W: authenticated handshake response, signature covering both nonces and boundAuthRequest
  W->>RP: presentation (ZK proof or BRC-52 keyring) as a general message over the now-authenticated session
  Note over RP,W: Session keyed to pid (§14.6). BRC-104 transports: POST .well-known/auth,<br/>x-bsv-auth headers. Same messages over WS or NFC framing.
```

## Requirements

### Requirement: RP authentication before any disclosure

The wallet SHALL validate an RP-signed request/challenge bound to the RP's
advertised stable identity and endpoint before establishing the holder's
relationship context, MUST reject a request whose asserted identity does not
match the authenticated one, and MUST NOT send any global holder identity as a
bootstrap step (Spec §14.2).

Because the SDK `initialRequest` carries identity key, nonce, protocol version,
message type and requested certificates with the signature arriving only in
the response, an asserted DID plus initial nonce cannot authenticate the RP
pre-context. The first message is therefore a normative **signed
pre-handshake authRequest**: a canonically encoded request object (encoding
OPEN, see below; target
endpoint, session nonce, expiry, requested certificates/predicates, purpose)
signed by a verification method **listed under the
`authentication` purpose** in the
RP's resolved `did:bsv` document — a key merely present in
`verificationMethod`, or one carrying only `assertionMethod`, MUST NOT
qualify (W3C DID verification relationships) — verified by the wallet
**before** any `k_RP`/context selection. **Consent gates the holder's first
outbound byte**: the SDK's `initialRequest` carries the wallet's public
`identityKey` in the first outbound message, so for a returning holder that
key IS holder-derived identification — the consent sheet MUST be shown and
approved **before** the `initialRequest` is sent, naming `Q_RP` as part of
what the RP will learn. The handshake is bound to the preflight as follows:
the extended `initialRequest` carries
`boundAuthRequest = SHA-256(exact authRequest bytes)` (the `initialRequest`
itself is unsigned), and the RP's handshake **response** signature covers
`boundAuthRequest` together with both session nonces — signing input
`bsv-brc-bind-v1 ‖ initiatorNonce ‖ responderNonce ‖ boundAuthRequest` —
so the binding bytes are the authenticated response signature's own input,
not an unauthenticated extension (encoding OPEN, see below). **Session reuse
(SDK skips the handshake) requires per-request binding:** a subsequent RP
authRequest on an established session is authorized only by (a) a fresh
handshake with a new `boundAuthRequest`, or (b) a signed per-request binding
token — signing input `bsv-brc-rebind-v1 ‖ sessionId ‖
SHA-256(exact authRequest bytes) ‖ nonce ‖ expiry`, signed by the RP's
`did:bsv` `authentication` key that signed the original authRequest (the key
the session `identityKey` is bound to) and verified before consent.
**Delivery ordering is normative:** the presentation (ZK proof or BRC-52
keyring — general messages, which the SDK sends only on an established
authenticated session) leaves the device **after** handshake verification
succeeds; no holder proof or credential travels before the session is
authenticated (Spec §14.2).

#### Scenario: Full positive HTTP transcript

- **WHEN** the wallet runs the baseline HTTP exchange against a compatible
  peer: signed authRequest → preflight verification → **consent (naming
  `Q_RP`) → then** `initialRequest` carrying `Q_RP` + `boundAuthRequest` →
  handshake signature over nonces + binding → presentation delivered as a
  general message over the authenticated session
- **THEN** a fixture of the complete transcript, verified by a peer
  implementation independent of this repo, validates end to end and is the
  reference positive case for the capability — once the extension encoding
  is pinned (OPEN below); until then the independent-peer run is recorded
  `missing (external corpus pending)`.

#### Scenario: Declined request sends zero holder-derived bytes

- **WHEN** the holder presses Deny and the full session capture (every
  outbound message AND header) is inspected
- **THEN** the only outbound traffic was the wallet's request-object fetches
  and RP-side verification — **no `initialRequest` was sent**, so no
  `identityKey`, `Q_RP`, or other holder-derived value left the device; and
  if a handshake was already sent for an approved flow that then failed
  before delivery, the consent journal records
  `session-initiated(relKey=Q_RP, authRequestDigest, rpAuthentication: verified|failed-per-stage)`
  — never `session-established` unless the SDK completed mutual
  authentication — with `delivery=none, outcome-unknown`, so the holder's
  history discloses exactly what the RP learned.

#### Scenario: Second approved request on a reused session binds its own authRequest

- **WHEN** an RP sends a second authRequest over a reused authenticated
  session (handshake skipped) with and without a valid `bsv-brc-rebind-v1`
  token, and an independent peer audits the association
- **THEN** the unsigned second request is refused before consent; with a
  valid rebind token the flow proceeds and the peer can attribute the
  delivered presentation to **that** authRequest's digest, not the first
  request's; a rebind token replayed under a different sessionId or expired
  nonce is refused (`E_AUTHBIND_MISMATCH`).

#### Scenario: Phishing RP

- **WHEN** an app asserts `did:bsv:X` but cannot produce the matching signature
  over its nonce/request
- **THEN** the flow aborts with `E_RP_AUTH` and zero holder data has left the
  device (candidate identity strings alone authenticate nobody).

#### Scenario: Assertion-only key and digest mismatch are refused pre-session

- **WHEN** (a) the authRequest is signed by a method that is listed in the
  RP's DID document but appears only under `assertionMethod`, and (b) the
  RP's handshake response signature verifies but covers a `boundAuthRequest`
  that does not hash the authRequest bytes the wallet verified
- **THEN** both attempts fail **before handshake completion**: (a) with
  `E_RP_AUTH` naming the missing `authentication` purpose, (b) with
  `E_AUTHBIND_MISMATCH`, and in neither case has any credential, proof, or
  holder-derived general message left the device.

### Requirement: RP session key bound to the authenticating DID key

The wallet SHALL verify that the RP's handshake `identityKey` is bound to the
`did:bsv` `authentication` key that signed the authRequest: it is that listed
key, or it carries a certification signed by that key in the OPEN encoding
below. Otherwise the wallet MUST abort with `E_RP_AUTH` before any
presentation, so a relay cannot forward a genuine authRequest under its own
key (Spec §14.4, §14.5).

#### Scenario: Relayed authRequest under another key fails

- **WHEN** a relay fetches a genuine authRequest signed by the RP's DID
  authentication key, forwards it, and completes the handshake under its own
  `identityKey`, with a valid response signature over both nonces and
  `boundAuthRequest`
- **THEN** the wallet aborts with `E_RP_AUTH` because the session key is
  neither the authenticating key nor certified by it, and no presentation or
  keyring leaves the device.

### Requirement: OPEN — Handshake binding extension encoding

The authRequest object encoding, the `bsv-brc-bind-v1` and
`bsv-brc-rebind-v1` tags (absent from the G.2 tag registry), the signing-input
framing and the session-key certification form are not pinned with vectors.
Until they are, the extension is unavailable for interoperable use:
capability declarations MUST NOT list BRC-103 presentation that relies on it
as interoperable (Spec §14.4, G.2).

#### Scenario: Unpinned extension stays off the interoperable surface

- **WHEN** a build ships before the extension encoding is pinned with vectors
- **THEN** its capability declaration marks BRC-103 presentation unavailable
  for interoperable use, and the release record shows the extension's
  vectors `missing (external corpus pending)`.

### Requirement: Relationship key as session identity

Ordinary BRC-103 exchanges SHALL carry the context's `identityKey` = `Q_RP`
(§8.2) in messages, certificate requests, HTTP headers and errors; the root/control
key and the device's BLS key `D` MUST NOT appear, and no response may leak
parent keys or linkage proofs into a relationship context.

#### Scenario: Cross-context leak test

- **WHEN** two live BRC-103 sessions of **distinct scopes** are pooled by
  colluding verifiers
- **THEN** their `identityKey`s differ and no shared derivable element ties
  them — while two RPs sharing an approved sector declaration on the same
  device intentionally present the **same** `identityKey` (see the
  sector-scope positive case), so "always distinct" is not the invariant.

#### Scenario: Approved sector sharing yields one key; forged grouping none

- **WHEN** two RPs covered by one valid signed sector declaration present on
  the same device, and separately when the declaration is invalid or
  unapproved
- **THEN** the valid case derives one identical `Q_RP` for both (single
  approved relationship), and the invalid case refuses the grouping, derives
  per-RP scopes, and shows the declaration (or its refusal reason) on the
  consent sheet.

### Requirement: Scope is wallet-derived, keyed to stable identity

`scope_RP` SHALL be derived by the wallet from the RP's authenticated
`did:bsv` (not its current keys), so RP key rotation does not silently
re-scope pseudonyms, and caller-supplied scope strings are ignored; sector
scopes require the signed group declaration surfaced on the consent sheet (Spec §14.2).

#### Scenario: RP rotates keys

- **WHEN** a returning RP presents rotated control keys under the same `did:bsv`
- **THEN** the same `pid` is re-derived and the holder's account continues.

### Requirement: Challenge and transcript binding

Every presentation SHALL bind a fresh, single-use, time-boxed verifier nonce
inside a transcript that pins the presentation scope, verifier identity, and the
holder's per-RP presentation key (session identity keys); a bare random nonce
without transcript binding is non-conformant (Spec §14.4).

#### Scenario: Relay attempt

- **WHEN** a malicious app replays a victim's valid proof over its own session
- **THEN** verification fails because the proof's bound relationship key and
  transcript do not match the presenting session.

### Requirement: Certificate request discipline

BRC-52 certificate requests on the unlinkable path SHALL be refused when
satisfying them would expose a root-linked certificate or a stable holder key
(the refusal explained in the consent UI); ZK presentations travel as profiled
general payloads (Spec §14.2).

#### Scenario: Over-broad request

- **WHEN** an RP requests certificates resolvable to the holder's root context
- **THEN** the wallet declines with a named reason and offers the predicate
  alternative where one exists.

### Requirement: Transport phasing — HTTP/WS now, NFC proximity a scoped milestone

Phase 0 ships BRC-103 over HTTP via BRC-104 (`.well-known/auth`,
`x-bsv-auth`) and WebSocket with identical context and binding rules. BRC-103
**over NFC proximity** needs work the passport reader does not provide —
wallet↔verifier transport framing, negotiated peer roles (wallet reader vs
verifier-emulated tag), and an offline source of authenticated RP identity
(freshness-bound cached RP `did:bsv` evidence) — so it is a Phase-1 milestone
with its own task (change tasks 4.12), not an assumed Phase-0 property; until
it lands, capability declarations MUST NOT list NFC proximity (Spec §14.1,
§14.4; review finding 18).

#### Scenario: Offline proximity present (milestone acceptance)

- **WHEN** an in-person verifier opens a BRC-103-over-NFC session with
  connectivity off, on two physical devices
- **THEN** full mutual-auth presentation completes using cached RP identity
  evidence, and the suite records both outcomes explicitly: fresh cached trust
  evidence accepted; expired cached evidence refused with a named error — no
  silent fallback to anonymous trust.

### Requirement: Mutual authentication visible to holder

Before any disclosure the app MUST show the verifier's identity and
accreditation and the exact attributes or predicates requested, letting the
holder refuse over-broad or unaccredited requests (Spec §14.5, §15.1).

#### Scenario: Unaccredited issuer shown

- **WHEN** the requested predicate can only be satisfied by an unaccredited source
- **THEN** the sheet marks the source unaccredited before approval, not after.

### Requirement: Sessions keyed to the pseudonym

Post-presentation sessions SHALL be keyed to `pid`; the app MUST NOT transmit
any cross-RP identifier within a session, and a hosted bridge in the path MUST
be configured such that it does not retain cross-RP correlation data (Spec §14.6).

#### Scenario: SSO without honeypot

- **WHEN** the holder uses SIOP/OIDC SSO across two RPs through a bridge
- **THEN** each RP stores only its own `pid`, and the deployment's bridge
  configuration (checked in conformance tests) forbids cross-RP retention.
