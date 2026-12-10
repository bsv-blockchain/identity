# personhood-commitment Specification

## Purpose

The cryptographic identity core the whole protocol hangs on: the presentation
secret `s`, the passport-derived personhood nullifier `n`, the enrolment
uniqueness tag, and the scoped pseudonym `pid` — plus the single canonical
suite (ciphersuite, tagged hashing, DSTs, scalar rules) that makes every value
byte-identical across conforming wallets (Spec §8.4, C.4, G.1–G.3).

## Canonical suite (pin table)

| Item | Value | Source |
|------|-------|--------|
| Ciphersuite id | `BLS12381G1-SHA256` (BBS sigs in G1; BBS public keys in G2; SHA-256) | G.1 |
| Unknown/empty ciphersuite id | encoding error | G.1 |
| Hash-to-curve | RFC 9380, `expand_message_xmd` over SHA-256; DST form `BLS12381G1_XMD:SHA-256_SSWU_RO_<tag>_` (`NU` for non-uniform), ≤255 printable ASCII, `_`-terminated, unique per use, never shared RO/NU | G.1 |
| Tagged hash | `H_tag(tag, m) = SHA-256(SHA-256(tag)‖SHA-256(tag)‖m)`; every variable-length field framed as 4-byte BE length + bytes | G.1 |
| Hash-to-scalar | RFC 9380 `hash_to_field` on the 32-byte `H_tag(tag,m)`, 48-byte xmd output, **exact fixed DST string `BSV-SCALAR-V1_`** (G.1 verbatim — including the trailing underscore; never derived from the curve-DST form), reduced mod r; zero rejected → re-hash with appended 1-byte counter | G.1 |
| Scalars | 32-byte big-endian, `0 < v < r`; zero rejected; secp256k1 scalar → this field rejected if in `[r, n)`, no modular reduction where injectivity matters | G.1 |
| Secret sampling | `s`, `d`, all hidden DL secrets: 48-byte `expand_message_xmd` expansion, reduced mod `r`, zero rejected by deterministic re-expansion with a counter byte — exactly the G.3 procedure (its inherent reduction bias is pinned protocol behavior, not a local bug to fix) | G.3 |
| `pid` base point | `P_RP = H2C(scope_RP)` in G1, DST suffix `BSV-PID-V1` | G.R3 |
| Message generators | per credential type+position, DST suffix `BSV-CRED-V1-<TYPE>-H<i>` | G.2 |
| Tags | `bsv-id-record-v1`, `bsv-holder-did-v1`, `bsv-absent-v1`, `BSV-PID-V1`, `BSV-PEDERSEN-V1`, `BSV-SCALAR-V1`, `bsv-device-presentation-v1`, `bsv-personhood-n-v1`, `bsv-uniqueness-tag-v1`, `bsv-rp-auth-v1`, `bsv-scope-v1` | G.2 |

`H_n` (for `n`) and `PRF_n` (for `tag`) are pinned with the enrolment circuit
(G.R8/G.7): the app MUST load them from the circuit parameter bundle, never
invent a local hash.

## Requirements

### Requirement: Single canonical instantiations

Every PRF/hash primitive (`s` derivation, `n`, `tag`, `pid`, `holderBinding`,
relationship-key HMAC, scope hash) SHALL be a single fixed instantiation
(function, field, input canonicalisation, output encoding) so identical inputs
yield byte-identical outputs across proof modes and wallet restores; a second
function for the same purpose (e.g. an HMAC or Poseidon variant of `pid`) is
non-conformant (Spec C.4).

#### Scenario: pid reproducible across modes

- **WHEN** the wallet computes `pid` for `(s, scope)` in unproven mode and inside a ZK presentation
- **THEN** both produce the same G1 point encoding because `pid = s·H2C(scope_RP)` is the only instantiation.

### Requirement: Presentation secret s

`s` SHALL be the BLS12-381 scalar in `[1, r)` produced by the pinned G.3
derivation from the root under its dedicated domain (spec 2; deterministic by
construction — and stated honestly, no statistical-uniformity claim is made:
over the 2²⁵⁶-root space the total variation from uniform can be as large as
about 0.075 (quantified in `key-management`); what the protocol needs —
secrecy, pre-disclosure unpredictability, and exact reproducibility for `pid`
stability — holds unconditionally); it MUST NEVER be disclosed to a verifier or relying party on any wire (no
presentation, receipt, or RP-visible byte contains it); transport of `s` is
permitted ONLY between the holder's own devices/key under authenticated
encryption (pairing, backup) and is movement, not disclosure; it MUST be
recovered through the root backup rather than by re-reading a document, and
MUST survive control-key rotation unchanged (Spec §8.4, §7.4).

#### Scenario: Never on the wire

- **WHEN** any presentation, enrolment submission, grant, or error payload leaves the device
- **THEN** it contains no encoding of `s` (only commitments/pseudonyms derived from it).

### Requirement: Personhood nullifier n

`n` SHALL be computed as `H_n(canonical(passport_identity))` over the document
number, the MRZ fields, and the SHA-256 hash of the chip's SOD — deliberately
excluding the DG2 facial image — using circuit-pinned `H_n` (G.R8). It is
deterministic and **not secret**. Biometric data is never taken as a
distinct input (Spec §8.4 verbatim): no facial image or template is hashed,
transmitted, or processed as a uniqueness input — the DG2 hash is "excluded"
in exactly this sense, mirroring the whitepaper's GDPR Art. 9 reasoning. The
SOD's digest itself does contain the issuer's per-group digests, DG2
included, as opaque components of the high-entropy chip-only value §8.4
deliberately includes; that component is never individually exposed, every
chip-holder can recompute it anyway (`n` is not secret), and it never varies
with anything the wallet chooses to read. Consistent with ICAO 9303 Part 9
§5.2 (conforming eMRTDs carry DG2), the G.R8 fixture pair is therefore the
SAME conformant document read with `includeImages` ON vs OFF — both MUST
yield one `n` because the SOD bytes never change — plus one nonconforming
DG2-absent chip recorded as a third edge case.

#### Scenario: Chip-read required

- **WHEN** someone has photographed only the photo page
- **THEN** they cannot compute `n` without the SOD hash from the chip, and the
  app's computation of `n` happens strictly after a successful authenticated chip read.

#### Scenario: No biometric input

- **WHEN** on-device face matching is enabled
- **THEN** no DG2 image or template **bytes** feed `n`, `tag`, or `pid` —
  the only DG2 influence on `n` is the issuer-fixed digest inside the SOD,
  identical whether face matching ran or not (G.R8 includeImages on/off
  pair, per the §8.4 characterization above).

### Requirement: Uniqueness tag discipline

`tag = PRF_n("bsv-uniqueness-tag-v1")` SHALL be computed inside the enrolment
proof, sent only to the enrolment registry, treated as personal data, and MUST
NOT be anchored on-chain, revealed to an RP, used in logs, or written to any
cache keyed with RP-visible data; the `gnull`-style global-set nullifier is
prohibited (Spec §10.7(i), C.4, §20.4).

#### Scenario: Tag leaves the wallet at enrolment

- **WHEN** enrolment completes
- **THEN** the wallet holds NO durable tag copy afterward — plaintext or
  encrypted — because C.4 records the tag exactly once, in the registry-side
  registration record; dispute reference resolves through the registry, and
  no RP-facing artefact from any session ever contained the tag.

### Requirement: n-derived values banned from presentations

No value derived from `n` or from `tag` — pseudonyms, keys, digests, or
truncated forms — SHALL appear in any presentation, consent receipt, analytics
event, or crash report; `pid` derivation MUST NOT be invertible toward `n`, and
`s`-derived and `n`-derived spaces MUST stay domain-separated (Spec §8.4, C.4).

#### Scenario: Colluding RP with a chip read

- **WHEN** an RP that has earlier read the holder's chip receives their `pid`
- **THEN** it cannot test equality against `H_n(...)`-derived material, because
  the presentation carries none.

### Requirement: Scoped pseudonym derivation

For each RP the wallet SHALL compute `scope_RP = H_tag("bsv-scope-v1", canonical authenticated RP identifier)`
itself — never accepted from the caller — and `pid = s·P_RP` with
`P_RP = H2C(scope_RP)` in G1 under DST suffix `BSV-PID-V1` (G.R3, §14.2).

#### Scenario: RP cannot choose its scope

- **WHEN** an RP requests a presentation suggesting its own scope string
- **THEN** the wallet ignores it and derives scope from the authenticated
  identifier (its `did:bsv` for BRC-103; registered client id for OID4VP).

#### Scenario: Sector scope

- **WHEN** a corporate group presents a signed, wallet-authenticatable sector-scope
  declaration binding member `did:bsv` identities to one scope key
- **THEN** the wallet may share one scope among declared members and MUST show
  the declaration on the consent sheet (Spec §14.2).

#### Scenario: EU certificate renewal must not move the account

HAIP signed requests identify the RP by an `x509_hash`-prefixed client
identifier whose wire value is derived from the leaf certificate's DER
(OID4VP §5.9.3) — and certificates renew. The scope input for an EU-mode RP
SHALL therefore be the **stable registered-party identifier** (the client-id
record in the pinned registration/trust-list source, with its certificate
binding consulted for authentication but never used as the scope input);
deriving scope from the wire certificate hash is non-conformant behaviour:

- **WHEN** a registered EU RP presents signed requests with a renewed leaf
  certificate (same legal entity, same registration, different DER)
- **THEN** the wallet derives the same `scope_RP` and the RP resolves the
  same `pid`/account
- **AND WHEN** two distinct registered parties share one trust anchor
- **THEN** their scopes and pids differ
- **AND WHEN** the registration mapping for a request is ambiguous (multiple
  registered parties match)
- **THEN** the wallet stops before any holder-data disclosure with a named
  reason.

### Requirement: holderBinding encoding

`holderBinding` SHALL be the scalar encoding of
`H_tag("bsv-holder-did-v1", canonical(root_DID))`, computed without exposing
the root DID, and used unchanged in every holder-facing credential and
device credential under that DID (`tier1-registry`, `tier23-issuer`,
`cdd-attestation`, `device-auth`). The registry-issued `transition-receipt`
is exempt: its fixed G.2 layout (`receiptSerial`, `oldSerial`, `newSerial`,
`operation`, `epoch`, `checkpointRef`) carries no binding field — its
holder linkage rides the checkpoint and the serials it names (Spec §10.6,
G.2, F.4).

#### Scenario: Rotation keeps bindings

- **WHEN** a control key rotates via a 2-of-2 DID update
- **THEN** `holderBinding` is unchanged in subsequently issued credentials.

### Requirement: Constants registry

All tags, DSTs, ciphersuite ids, and framing rules SHALL live in
`core/constants/domainTags.ts` mirroring the G.2 table; changing a credential
layout MUST allocate a new tag, retired tags MUST never be reassigned, and unit
tests MUST assert byte-exact vectors for `H_tag`, framing, and DST construction.

#### Scenario: Tag collision guard

- **WHEN** a developer adds a tag already present in the registry
- **THEN** the test suite fails at CI on duplicate tag registration.

### Requirement: Versioned derivation table with published vectors

Cross-wallet reproducibility (identical `s`, control keys, and `pid` from one
root) needs more than "distinct, tagged domains": the project SHALL publish a
versioned derivation table — root-to-role labels, exact byte inputs, the
control-key and `s` derivations, canonical `pid` input/output encodings, and
the **ordered date representation: an offset day-count scalar
`enc(D) = daysSince1850-01-01(D) + 1` — equivalently `unixDays(D) + 43,830`
(the epoch distance is 43,829 days and the encoding is 1-based: 1850-01-01
→ 1, never 0) — injective
and order-preserving by construction over the supported civil interval
**1850-01-01..2100-12-31**, mapping to allowed scalars `1..91,676`: always
`> 0`, never the rejected zero, and unsigned range comparisons agree with
civil-date order across the Unix epoch (1969-12-31 → 43,829 < 1970-01-01 →
43,830 — no modulo wraparound in the supported range)**; dates outside the
interval are `predicate-unavailable`; an MRZ-ambiguous date carries **no
single date scalar** — instead a signed **candidate-interval record**
(`(enc(min), enc(max))` over ALL VALID candidate full dates — the two-digit
year is expanded across **every century whose insertion lands inside
1850-01-01..2100-12-31 AND names a real calendar date**, so candidate sets
have size one, two, or THREE (digits `500101`: 1850-01-01 (`enc` 1 — the
18xx candidate survives precisely because it sits at the interval floor),
1950-01-01 (`enc` 36,525), 2050-01-01 (`enc` 73,050); digits `000229`: only
2000-02-29 (`enc` 54,846) — 1900 and 2100 are not leap years), plus the
two-digit source string), and the **v1 predicate policy for ambiguous provenance is
`predicate-unavailable`**: date predicates over a candidate interval MAY
become a conservative-positive mode (monotone in date: positive iff ALL
candidates qualify, ⇔ `enc(max) ≤ cutoff`; otherwise indeterminate) once the
G.R4 interval construction is pinned, and until then
MUST be declared unavailable, never approximated; the admissible
reference-date policy window (defined once in `zk-presentations`, "Admissible
reference-date policy" and "Admissible birth-date predicate form"; tolerance
and window length are declared deployment parameters); and the leap-day conventions, which bind in **both
directions**: a Feb-29 birthday resolves its anniversary to Mar-01 in
non-leap reference years, AND a computed age cutoff `refDate − k·y` landing
on Feb-29 of a non-leap birth-year resolves BACKWARD to Feb-28 — rolling
forward would accept an 03-01-born holder a day early (vector:
`age_over_18` at refDate 2024-02-29 → cutoff 2006-02-28, `enc` 57,037: a
2006-02-28 holder PASSES inclusive, a 2006-03-01 holder FAILS)** —
and a versioned vector file (root → `s`, control public keys, `pid` for fixed
scopes, including restore-after-rotation, plus date-comparison vectors whose
expected values an issuer, prover, and verifier independently compute),
consumed by the conformance runner.
Where a suite selection is still Open (G.7), the affected mode MUST be marked
*unavailable for interoperable use* in capability declarations rather than
implemented ad hoc (review finding 9).

#### Scenario: Two builds, one root, one account

- **WHEN** two wallet builds (or a Node harness and a device build) restore the
  same root secret
- **THEN** every published vector matches byte-for-byte, and a build passing
  only its own generated fixtures fails CI on the shared vector file.

### Requirement: OPEN — Generator DST procedure

Whether G.2's per-type, per-position generator DSTs (`BSV-CRED-V1-<TYPE>-H<i>`)
replace or parameterize the BBS drafts' own generator procedure is open
(G.7). Until it is pinned with vectors, the wallet MUST take generators only
from the pinned suite bundle and MUST mark BBS modes unavailable for
interoperable use (Spec G.2, G.7).

#### Scenario: Generators come only from the bundle

- **WHEN** a build ships before the generator procedure is pinned
- **THEN** no generator is derived locally, and the capability declaration
  marks BBS modes unavailable for interoperable use.
