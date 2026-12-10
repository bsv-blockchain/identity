# credentials Specification

## Purpose

Credential storage and representation in the wallet: the canonical W3C VCDM 2.0
model, the six credential types of G.2 (five wallet-owned; `mandala-member` is the sixth, named for corpus completeness but out of wallet scope), the selective-disclosure
encodings (SD-JWT VC, ISO/IEC 18013-5 mdoc, BRC-52 keyrings), status handling,
and the disclosure index that lets the wallet answer any request with minimum
disclosure (Spec §11, Appendix C.1–C.3).

## Lifecycle

```mermaid
stateDiagram-v2
  [*] --> Issued: Tier-1 blind-sign (registry, G.R8)\n| Tier-2/3 OpenID4VCI (issuer over existing s,n,holderBinding via G.R2)\n| CDD attestation (custodian)
  Issued --> Presented: any encoding, BBS randomized per show (G.R1)
  Presented --> Presented
  Issued --> StatusChecked: accumulator membership (presented path, G.R5)\n| status lists (verifier-alone path, C.3)
  Issued --> Superseded: F.3 Replace / eviction / s-migration\n(linked issuer+CDD creds go stale too — re-issue via G.R2)
  Issued --> Expired: validUntil / document expiry
  Superseded --> [*]
  Expired --> [*]
```

## Credential types (G.2 — logical message order)

| Type | Issuer | Messages | Allowlist |
|---|---|---|---|
| `tier1-registry` | enrolment registry | `id`, `s`, `serial`, `holderBinding`, `n`, metadata, attributes | registry active set |
| `tier23-issuer` | Tier-2/3 issuer / qTSP | same; `n` = sentinel where no document-bound uniqueness | issuer allowlist |
| `cdd-attestation` | CDD custodian | same, §10.10 attributes | custodian allowlist |
| `device-auth` | DID-state updater | `deviceSerial`, `holderBinding`, `d`, `documentVersion`, `validFrom`, `validUntil` | device allowlist |
| `transition-receipt` | registry (F.4) | `receiptSerial`, `oldSerial`, `newSerial`, `operation`, `epoch`, `checkpointRef` | none (valid for published handover period, bound to checkpoint) |

Unused positions carry the sentinel `H_tag("bsv-absent-v1", type‖position)` as
a scalar — never zero. `serial` is issuer-random ≥128 bits. A type header binds
type + message count `L` so cross-type substitution fails.

## Requirements

### Requirement: Canonical model and per-claim addressability

Stored credentials SHALL follow the format-native storage contract (review,
round 3): (a) BSV-profile credentials are W3C VCDM 2.0 documents
(`BsvIdentityCredential` per C.1) whose claims are individually addressable
for selective disclosure or predicate proof without revealing neighbours,
carrying tier/LoA, attesting source, validity period, and a status pointer
as verifiable metadata (Spec §11.2, C.1); (b) **externally issued native
formats (SD-JWT VC, mdoc/IsoMso) are stored as the original authenticated
bytes** — issuer-signed JWT/ISSuerAuth and per-claim CBOR exactly as
received — plus a holder-key reference and native disclosure set; a local
VCDM **projection** MAY exist for indexing, matching, and consent-sheet
rendering, but it is explicitly *local, unsigned, and non-authoritative*:
it MUST NOT be presented in place of the original bytes, MUST NOT
manufacture issuer-signed fields (a local projection cannot sign), and
presentation relies on the original bytes verified under the original
authority — never a re-encoding of signatures across formats.

#### Scenario: Native credential without a BSV tier round-trips

- **WHEN** an SD-JWT VC PID lacking any BSV tier claim is ingested under
  P0, the phone restarts, and the credential is presented TWICE with
  different nonces and different disclosure subsets
- **THEN** equality is asserted only over the issuer-signed structures — the
  issuer JWT bytes and **each selected original disclosure** hash-identically
  to ingestion (RFC 9901 §3.2); the **KB-JWT is freshly built per request
  and verified separately** (never required to hash-match across the two
  presentations); verification uses the issuer's original authority (no BSV
  tier implied or fabricated), the local index located it, and consent
  rendered from the projection while disclosure carried native claims only.
  For an mdoc, the oracle additionally requires validation of the
  issuer-authenticated items AND a **device signature bound to the current
  transaction/nonce** — a valid issuer-signed MSO alone MUST NOT pass as
  device possession.

#### Scenario: Issuance is earned, not fixture-seeded

- **WHEN** a P0 build claims the EU issuance capability and the E2E gate
  runs WITHOUT any preloaded credential — a first-time holder completes the
  supported OpenID4VCI issuance against an **independent issuer** before the
  first presentation
- **THEN** ingestion, persistence, and presentation succeed off a genuinely
  issued credential; the fixture-seeded storage test remains but is
  labelled storage-only and cannot alone certify the issuance capability
  (round 4).

#### Scenario: Age predicate without birthday

- **WHEN** a request asks `age_over_18`
- **THEN** the wallet can satisfy it from the `age_over_18` claim or a Layer-B
  predicate over `birthdate` without disclosing the date.

### Requirement: Securing mechanisms per curve

Credentials secured under a secp256k1 key (self-issued Tier-1; Tier-2/3 issuers
using their `did:bsv` key) SHALL use an enveloping **VC-JOSE-COSE proof with
ES256K**; a Data Integrity proof is used only where the key matches a
standardized cryptosuite (e.g. P-256 at the EU boundary). Verifier code MUST
treat a self-issued proof as holder-assembly only, with assurance derived from
re-validating the ICAO 9303 `evidence` chain (Spec §11.3). When a verifier elects **attribute-level** ICAO revalidation, that path is
byte-level: for each disclosed attribute the payload carries the
authenticated bytes of the data group it was projected from (the SOD signs a
hash over each whole group — a hash plus a projected value proves no link
between them), and the verifier recomputes each group's digest over the
supplied bytes against the SOD before trusting the value. This is a property
of the ICAO evidence mode, not a general weakening of selective disclosure:
claim-level SD-JWT presentation stays individually addressable, and a
predicate request satisfied without DG bytes discloses no neighbours. A
claim-level disclosure from a self-issued VC that carries neither DG bytes the
verifier revalidates nor a zero-knowledge proof over the evidence is
self-asserted, and verifiers MUST NOT treat it as attested;
because DG bytes expose every field in their group, the consent sheet MUST
show the full neighbour set before sharing (Spec §11.3).

#### Scenario: Self-issued VC verified correctly

- **WHEN** the wallet shares a self-issued Tier-1 VC carrying passport data
- **THEN** in the attribute-level revalidation mode the sharing payload
  makes `evidence` complete — DSC→CSCA chain, SOD, DG hashes, **and the
  authenticated DG11 bytes** the projected date lives in — the verifier
  recomputes the DG11 digest from those bytes against the SOD before
  trusting the date, and the consent sheet has shown the holder that the
  whole DG11 neighbour set goes with them; a digest-only bundle in this mode
  is rejected as `evidence-incomplete`, while the same request answered by
  claim-level selective disclosure ships no DG bytes at all and is therefore
  self-asserted, which the verifier MUST NOT treat as attested (Spec §11.3).

### Requirement: Encoding matrix

Each credential SHALL be expressible in at least one selective-disclosure
encoding — SD-JWT VC (`application/dc+sd-jwt`, `vct` chosen to leak nothing,
`cnf` holder key for KB-JWT, `status` → Token Status List, salted claim
digests with ≥128-bit salts), mdoc (CBOR, namespaced data elements, Mobile
Security Object), BRC-52/53 keyring (per-field BRC-2 encryption, BRC-3
signatures, UTXO-outpoint revocation) — and where §10 unlinkability applies the
BBS form is additionally required; SD-JWT alone MUST NOT serve an unlinkable
request (Spec §11.4, C.2).

#### Scenario: Unlinkable-only request with only SD-JWT held

- **WHEN** an RP **requires** unlinkability but the matching credential exists
  only in SD-JWT form
- **THEN** the wallet terminates with `re-issuance-required` (effective
  Phase-1) or `E_PHASE_UNSUPPORTED` (pre-effective-Phase-1, flag included)
  and presents nothing — mode taxonomy, spec 10; the BBS re-issuance
  follow-up (spec 9) is offered ONLY in the effective-Phase-1 case, since a
  build that cannot complete re-issuance must not offer it; a linkable
  presentation happens only if the RP declares acceptance (Spec §14.2).

### Requirement: Multi-format issuance, never re-encoded signatures

Cross-format availability SHALL be achieved by multi-format issuance (each
encoding signed in its own right) or issuer-mediated re-issuance; the wallet
MUST NOT present a re-encoded credential under the original signature's
authority. Issuance-linking (G.R2) applies only to BBS targets: an SD-JWT
encoding is issued over the claims alone, and `s`, `n` and `holderBinding`
never reach its issuer (Spec §11.3, §19.1).

#### Scenario: BBS → SD-JWT conversion attempted

- **WHEN** a flow would convert a BBS credential to SD-JWT client-side, and
  separately for a Tier-1-only holder whose BBS credential comes from the
  registry with no claims-holding issuer
- **THEN** the app instead requests §19.1 multi-format issuance of the SD-JWT
  encoding from the issuer over the claims only: `s`, `n` and `holderBinding`
  never go to the SD-JWT issuer, and G.R2 is not used for an SD-JWT target;
  for the Tier-1-only holder the conversion is unavailable, since the
  registry never receives the claims (Spec §11.3), and the wallet says so.

### Requirement: Status handling

The wallet SHALL support both status layers: interoperable pointers (W3C
Bitstring Status List entry or SD-JWT/mdoc Token Status List) for
verifier-alone checks, and accumulator membership (spec 10) for
presentations requiring no issuer contact; `device-auth` validity windows
(`validFrom`/`validUntil`) MUST be enforced at presentation (Spec C.3, §10.6, G.R6).

#### Scenario: Expiry inside validity check

- **WHEN** the verifier's current time falls outside the device credential's
  validity range
- **THEN** presentation building fails locally with `E_DEVICE_REVOKED`-class
  guidance rather than emitting a proof that will be rejected.

### Requirement: Credential store integrity

The encrypted store SHALL index credentials by type, issuer, tier, expiry,
allowlist association, and per-claim presence; it MUST NOT key entries on proof
bytes or any `n`-derived value, and MUST survive app upgrades with vector-tested
migration (Spec §20.5, §21.2).

#### Scenario: Upgrade migration

- **WHEN** the app upgrades across a credential-layout tag change (new G.2 tag)
- **THEN** old credentials remain readable under their recorded tag, and new
  issuances use the new tag without rewriting old proofs.

### Requirement: Upgrade without forking identity

Tier upgrades SHALL add a `tier23-issuer` credential over the holder's existing
`s`, `n` (where present) and `holderBinding` through issuance-linking (G.R2);
an upgrade NEVER mints a fresh `s` or changes existing `pid`s, and the wallet
MUST present both credentials (with same-hidden-`s` equality) when a request
requires both uniqueness and the higher tier (Spec §12, G.2).

#### Scenario: Tier-2 upgrade keeps accounts

- **WHEN** the holder upgrades Tier-1 → Tier-2 at an issuer
- **THEN** all existing RP `pid`s are unchanged and a "tier ≥ 2 AND unique
  enrolment" request is satisfiable with the paired proof.

### Requirement: Linked-credential staleness

After an `s`-migration or DID re-binding, the wallet SHALL mark linked issuer and
CDD credentials stale (their hidden values no longer join the registry
credential), block join-presentations locally, and guide re-issuance via G.R2
against the new registry credential plus old-credential revocation (Spec G.2).

#### Scenario: Stale join blocked pre-flight

- **WHEN** a request needs registry + issuer credentials joined but the issuer
  credential still carries the old `s`
- **THEN** the app declines building the doomed proof and offers re-issuance.

### Requirement: OPEN — Registry/issuer split and eviction install path

The registry/issuer credential split and the G.2 eviction install path,
including the issuer-signed (`tag`, evidence reference) binding, are open
(G.7) and need review with G.R2. Until they are pinned with vectors, the
wallet MUST mark the `tier1-registry`/`tier23-issuer` split and
eviction-installed credentials unavailable for interoperable use (Spec G.2,
G.7).

#### Scenario: Eviction path not claimed before the pin

- **WHEN** a build ships before the split and the eviction install path are
  pinned
- **THEN** the capability declaration marks the
  `tier1-registry`/`tier23-issuer` split and eviction-installed credentials
  unavailable for interoperable use.
