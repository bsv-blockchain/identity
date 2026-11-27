# presentation-oid4vp Specification

## Purpose

The W3C/eIDAS presentation edge: OpenID for Verifiable Presentations (OID4VP
1.0) under the High Assurance Interoperability Profile (HAIP 1.0 —
`response_type=vp_token` only; SIOP identity binding sits outside the HAIP
v1.0 profile),
plus the ISO/IEC 18013-7 Annex C mdoc path and the dual-stack WebAuthn
pseudonym requirement. One identity serves this edge and BRC-103 without
re-issuance (Spec §14.1, §19.2, §19.7).

## Request intake and response

```mermaid
sequenceDiagram
  autonumber
  participant RP as EU relying party (registered)
  participant OS as Deep link (haip-vp:// / universal link) or QR
  participant W as Wallet
  participant ISS as BSV issuer (registered RP, for re-issuance)
  RP->>OS: OID4VP request (signed request object, client_id, nonce, audience)
  OS->>W: haip-vp:// deep link with client_id + request_uri (inline requests are out of this profile)
  W->>RP: fetch signed request object · verify signature + client mode (pinned HAIP set)
  W->>RP: verify RP access certificate (wallet does this itself — never delegated to browser/OS)
  W->>W: DCQL match against held credentials · derive scope_RP from registered party (personhood spec)
  alt a conforming presentation exists for the request
    W-->>RP: consent - direct_post.jwt (encrypted): per-format payload, SD-JWT VC with KB-JWT or mdoc, BBS path via private extension carrying the Q_RP proof
  else unlinkable-only required with only SD-JWT held
    W-->>RP: nothing presented - completes re-issuance-required (Phase-1) or E_PHASE_UNSUPPORTED (pre-Phase-1)
  end
  opt SAME-DEVICE flow only, either branch (HAIP 5.1 - verifier redirect return follows BOTH accepted and error direct_post responses - cross-device QR completes at the POST plus a status page)
    RP-->>W: HTTP response to direct_post carrying redirect_uri (HAIP: returned to the wallet)
    W->>OS: wallet follows redirect_uri in the original user-agent session
    OS->>RP: same-session return reaches the verifier - accepted, flow closed
  end
  opt EUDI re-issuance follow-up - a SEPARATE exchange, not an RP forward (Spec §19.4)
    W->>ISS: new authenticated session - issuer as verifier with its own client_id, nonce, audience
    W->>ISS: holder presents the PID baseline to the ISSUER, never via the requesting RP
    ISS->>W: OpenID4VCI issuance of the BBS credential - PLAIN for first-time holders (no G.R2 link, a new distinct identity disclosed before consent), G.R2 linking ONLY over an existing active BBS credential
  end
```

## Requirements

### Requirement: Pinned HAIP mode set

The wallet SHALL implement OID4VP 1.0 under HAIP 1.0 with an explicitly
pinned set of client-identification schemes, request-signing algorithms, DCQL
query features, response-encryption modes, and verifier-attestation modes;
unpinned modes MUST be refused, not opportunistically negotiated. HAIP §5
mandates `response_type=vp_token` alone: a combined presentation +
identity request (`response_type=vp_token id_token`) is **outside the HAIP
v1.0 profile** — such requests are refused with a named profile error rather
than half-served — and SIOP-based identity binding MAY return only through a
future named profile revision (Spec §19.2, HAIP §5).

#### Scenario: Weak mode offered

- **WHEN** a verifier requests an unsigned request object in a mode outside the
  pinned set
- **THEN** the wallet refuses with `E_RP_AUTH` and logs the mode name only.

### Requirement: Wallet-side access-certificate verification

The wallet SHALL verify a relying party's access certificate itself during
request processing and MUST NOT delegate that verification to the browser, OS,
or any intermediary application (Spec §19.2).

#### Scenario: Browser handoff

- **WHEN** a request arrives through a web browser redirect
- **THEN** certificate verification still executes inside the wallet's
  verification pipeline before consent is shown.

### Requirement: Response binding

Responses SHALL be bound via the protocol's native mechanisms — `client_id`,
`nonce`, audience-bound response, signed request object or verifier
attestation, and transcript binding per the standards — KB-JWT carries
`nonce` and `aud = client_id` and its `sd_hash` binds the presented SD-JWT
and disclosures (RFC 9901 §4.3, OID4VP App. B.3.6); the response endpoint
itself is a verifier-side freshness/replay check, NOT a signed KB-JWT field
— and the app MUST NOT assume generic TLS channel binding (Spec §14.4).

#### Scenario: Response-URI replay

- **WHEN** an attacker replays the captured **inner SD-JWT+KB** to verifier
  B — re-embedded in a fresh `direct_post.jwt` encrypted to B's
  request-specific ephemeral key, because B cannot open A's HAIP envelope at
  all — and B accepts the same presentation type
- **THEN** B decrypts, verifies, and rejects on its mandatory `aud =
  client_id` check (the holder signature remains cryptographically valid —
  a valid signature over the WRONG audience is still a failed verification
  per RFC 9901 §7.3), the `sd_hash` binds content but no endpoint, and the
  wallet's proof was bound to the original transaction's nonce and audience
  — never a claimed signed `response_uri`; the fixture ships in the corpus
  as the audience-negative pair.

### Requirement: Credential formats at the EU boundary

For EU counterparties the wallet SHALL act as an **OpenID4VCI issuance client and
OID4VP presentation endpoint**: it accepts SD-JWT VC and ISO/IEC mdoc
credentials in the ETSI TS 119 472-1 V1.2.1 profiles per the binding
implementing acts (issuers sign), presents in those formats, and additionally
supports the BBS path for unlinkable presentations; W3C VCDM presentation at
the boundary is optional (kept only for ecosystems that consume it) (Spec §19.1,
review finding 15). **Baseline issuance is phase-assigned (round 4):** the
first-presentation E2E must run against a credential obtained through a
real issuance exchange with an **independent issuer** in the phase that
ships the client (task 4.14, P0 for SD-JWT); a fixture-seeded store proves
storage only, and no build may claim the issuance capability from fixtures
alone.

#### Scenario: Pinned-mode artefact and positive fixtures exist

- **WHEN** a build claims OID4VP/HAIP conformance
- **THEN** a versioned pinned-mode artefact (client-identification schemes,
  request-signing algorithms, DCQL feature set, response-encryption modes,
  verifier-attestation modes) ships under `src/transport/oid4vp/`, AND a
  complete valid request/response fixture pair per supported format is in the
  corpus — a peer implementing from the artefact alone accepts the wallet's
  positive exchange, not merely its refusals.

#### Scenario: mdoc verifier

- **WHEN** a verifier queries via the mdoc profile (proximity 18013-5 or
  remote 18013-7 Annex C)
- **THEN** the wallet responds with CBOR data elements and a valid Mobile
  Security Object proof, without requiring the verifier to resolve `did:bsv`.

### Requirement: v1.1 baseline redirect exchange (selected, phase-split)

The v1.1 release SHALL ship the HAIP §5.1 redirect exchange as its selected
baseline — signed request via `request_uri`, encrypted `direct_post.jwt`
response, wallet deep-link scheme `haip-vp://` (an ecosystem-specific
`haip://` requires a separate named agreement and is excluded until one
exists) — with **separate, complete examples per format**, split across the
phase gates: the **P0 release** ships (a) baseline SD-JWT VC + KB-JWT and
(b) mdoc transcripts and its peer validation covers exactly those two, with
the private extension **absent from the build**; the **Phase-1 build** adds
(c) the BBS private extension carrying the `Q_RP` proof-of-possession
envelope, gated on a peer that supports it **and** the actual Phase-1
prover (task 4.5). For **same-device** flows the transcript SHALL also close
the HAIP §5.1 user-agent leg exactly as the profile assigns the duties: the
verifier's response to the accepted `direct_post` **returns a `redirect_uri`
to the wallet**, and **the wallet MUST follow it** by navigating the original
browser session — the verifier in turn MUST reject a missing return or a
return arriving in a different session (HAIP §5.1; the leg is a wallet
action, not a browser-automatic side-effect). A transcript ending at
`direct_post.jwt` is incomplete. Both release configurations —
P0-without-extension and
Phase-1-with — MUST be demonstrated. Grouping formats under one generic
"response" arrow, requiring P0 to pass a transcript whose prover is P1, or
deferring to a future mode manifest without a shipped positive exchange, is
non-conformant (review, rounds 2–3).

#### Scenario: Baseline examples validated against an independent peer

- **WHEN** the P0 per-format transcripts (a, b) are replayed against a peer
  implementation independent of this repo's manifest, with the private
  extension compiled out
- **THEN** both validate (request signature, scheme, encryption, format
  proof, and same-device `redirect_uri` return completing in the original
  user-agent session — with a different-session return rejected), and the
  Phase-1 transcript (c) is separately replayed against a
  peer advertising the extension plus the real prover, its `Q_RP` possession
  check passing — peer acceptance, not the local parser, is the conformance
  event.

### Requirement: Dual-stack pseudonyms

Where an EU obligation applies, the wallet SHALL support WebAuthn (Level 2)
pseudonyms per CIR 2024/2979 Annex V **and** the zero-knowledge `pid`, keeping
the two constructions distinct and never claiming that `pid` satisfies the
WebAuthn pseudonym requirement (Spec §19.7).

#### Scenario: Pseudonym request type

- **WHEN** a relying party requests the legal-obligation pseudonym
- **THEN** the wallet answers with the WebAuthn-derived value; a ZK-path
  request receives `pid`; a request conflating the two is rejected with explanation.

### Requirement: SIOP-first, bridge-honest

Self-issued (SIOP) presentation or direct RP verification SHOULD be preferred
over a hosted identity provider; where a hosted bridge is used, its
configuration MUST forbid cross-RP correlation retention, and the holder-facing
sheet states which path was taken (Spec §14.6).

#### Scenario: Bridge disclosure

- **WHEN** a presentation is routed through the bridge
- **THEN** the consent sheet names the bridge as an observer of that
  presentation's relationship metadata.

### Requirement: Re-issuance instead of ZK-over-baseline

The wallet MUST NOT attempt zero-knowledge proofs over already-issued
SD-JWT/mdoc credentials (the suite verifies neither their ECDSA signatures nor
their SHA-256 digests); the EUDI path is presenting the baseline credential to
an accountable issuer acting as a registered RP. Upgrades over existing
secrets use issuance-linking (G.R2) **only where an active BBS credential
exists to join against**; a first-time holder with no BBS credential receives
**plain, unlinked** OpenID4VCI issuance — a new distinct identity, disclosed
as such before consent, per the first-time-holder requirement below
(Spec §19.4).

#### Scenario: Unlinkability requested on a PID

- **WHEN** a verifier wants an unlinkable over-18 but the holder's proof lives
  in an EU PID issued as SD-JWT
- **THEN** the wallet presents nothing to this request and completes it with
  the single outcome chosen by the EFFECTIVE phase — build ceiling AND the
  `phase1.enabled` runtime flag, per the architecture rule that the flag can
  disable but never create — identically to the credentials spec's
  same-input case (spec 7): anything not effectively Phase-1 answers
  `E_PHASE_UNSUPPORTED` (no re-issuance path exists to promise), an
  effectively-Phase-1 build answers `re-issuance-required`; it then
  offers the consented re-issuance to a BBS credential (visible issuer) as a
  separate follow-up exchange, and the unlinkable presentation is made in a
  LATER exchange from that credential — never inside the request that
  terminated `re-issuance-required`, whatever the verifier says it is
  willing to wait for

### Requirement: Proof of possession of Q_RP in ZK-path responses

A response envelope carrying a `zk-presentation` payload MUST include an
explicit **proof of possession under `k_RP`** (signature over the transcript
tuple: nonce, audience, response URI, scope, `Q_RP`, payload digest,
timestamp), verified by the relying party before acceptance — audience,
response-URI, and nonce checks alone do not tie the ZK statement's referenced
relationship key to the presenting channel (Spec §10.3(g), §14.4; review
finding 15).

#### Scenario: Wrong relationship key refused

- **WHEN** a valid ZK payload is paired with a PoP signed by another context's
  key
- **THEN** verification fails with a binding error, and a negative fixture for
  exactly this substitution ships in the corpus.

### Requirement: Re-issuance prerequisite states and first-time holders

G.R2 issuance-linking requires an existing **active** credential to join
hidden messages against. The wallet MUST model the prerequisite explicitly: a
first-time EU holder with only a baseline PID (no profile credential) follows
plain OpenID4VCI issuance **without** linking — a new distinct identity,
disclosed as such before consent; a linked-re-issuance/upgrade request against
a missing, superseded, or revoked join credential is refused with
`credential-prerequisite-unmet` and routed to Tier-1 enrolment or the issuer,
never attempted blindly (Spec §19.4, G.R2).

#### Scenario: First-time versus already-enrolled

- **WHEN** re-issuance is triggered once with an active registry credential and
  once with none
- **THEN** the first links `s`/`n`/`holderBinding` (accounts continue) and the
  second issues unlinked behind an explicit "new separate identity" notice on
  the consent sheet.

#### Scenario: Restart during issuance

- **WHEN** the app is killed mid-OpenID4VCI issuance
- **THEN** resuming completes or cleanly aborts without duplicating a
  credential or leaving a half-written store record (attested by E2E).
