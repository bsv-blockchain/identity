# passport-reading Specification

## Purpose

Tier-1 data acquisition (Spec §12) built on the existing
**`expo-nfc-passport-reader`** Expo module (`../expo-nfc-passport-reader`,
pinned at `14e4966`): camera MRZ OCR → `readPassport` (iOS NFCPassportReader/
CoreNFC attempts PACE and local CA where the chip allows — the pinned wrapper
sets no `skipPACE`/`skipCA` — falling back to BAC; Android jmrtd/`IsoDep`
attempts PACE, then BAC — unless a plain `EF.COM` read succeeds first, in
which case NEITHER mode was negotiated at the pin (see "Session
robustness" and the pipeline) → on-device Passive Authentication verdicts
and SOD evidence → nullifier `n`. The module reads and cryptographically verifies; the app governs
trust-list currency, assurance labelling, capability classes, data-group read
state, and what leaves the device. Either negotiated mode satisfies Spec §12
("PACE or BAC"); Active Authentication arrives as an extension of this same
module (Phase 1), never a second reader.

## Pipeline

```mermaid
sequenceDiagram
  autonumber
  participant H as Holder
  participant OCR as Camera OCR (on-device)
  participant APP as App logic (identity-core)
  participant M as expo-nfc-passport-reader (native)
  participant C as Passport chip
  H->>OCR: scan photo page
  OCR->>APP: raw text
  APP->>APP: findMrz / parseMrz → validated bacKey (check digits + misread repair)
  APP->>M: readPassport({ bacKey, includeImages?, masterListPath?, maxReadAmount? })
  M->>C: session negotiation - both OSes attempt PACE where the chip allows, fall back to BAC, except pinned Android which skips BAC entirely when a plain EF.COM read succeeds (negotiated NEITHER)
  M->>C: read DG1, DG11, EF.SOD (DG15 for AA profiles, DG2 only if includeImages)
  M->>M: Passive Authentication: SOD signature, DG hashes, DSC→CSCA chain
  M-->>APP: PassportResult { parsed fields, mrz, verification{ 3 verdicts, errors,<br/>securityObject{ sod (base64 DER), certs, hashAlgorithm, per-DG hashes } } }
  APP->>APP: gate on verdict semantics · classify DG states · (P1 with circuit) n = H_n(...) · P0 stores SOD bytes only (task 3.3 split)
  M->>M: (Phase 1) retain PassportEvidenceHandle: raw SOD + raw bytes per DG read
  Note over APP,M: Phase 1 extension: Active Authentication over a supplied<br/>challenge (AA responses may exceed 256B → useExtendedMode)
```

## Verdict semantics (module contract — read before coding UI)

`readPassport` resolving means **the chip answered**, not that the document is
genuine. Authenticity lives entirely in `verification`:

| Field | Means | Consequence for the app |
|---|---|---|
| `documentSigningCertificateVerified` | SOD signature checks out under the DSC inside it | necessary, not sufficient |
| `passportDataNotTampered` | each **read** data group hashes to the SOD's claim | says nothing about DGs not read — enrolment requires at least DG1 (+DG11 where advertised); per-group state must be classified (below) |
| `passportCorrectlySigned` | DSC chains to a trusted CSCA | **the forgery-catching check**; `false` ⇒ issuer not established ⇒ no Tier-1 enrolment |

An attacker with their own key pair can pass the first two; only the CSCA chain
stops a fabricated document. Without a master list the module keeps
`passportCorrectlySigned=false` and explains via `verification.errors`.

## Requirements

### Requirement: MRZ capture through module helpers

The app SHALL capture MRZ via on-device OCR and normalize it with the module's
`findMrz`/`parseMrz` (full check-digit verification + common misread repair)
into the `bacKey` (`documentNo`, `birthDate`, `expiryDate`), and MUST NOT
upload images or MRZ text for recognition (Spec §12, P12).

#### Scenario: No OCR offload

- **WHEN** OCR quality is poor
- **THEN** retries stay local and only the derived `bacKey` is passed to the
  native module; the raw image is discarded after the session.

### Requirement: Chip read via the module, verdict-gated

The app SHALL perform chip reads exclusively through `readPassport` and gate
progress on the verdict table above: enrolment requires
`passportCorrectlySigned && documentSigningCertificateVerified &&
passportDataNotTampered` with the required data groups covered; any `false`
maps to named UI (`E_PA_TRUST` family) never to a silent pass, and the full
`verification` object (with `securityObject`) is retained **for the enrolment
session** inside encrypted evidence, then resolved by the raw-evidence
requirement's terminal-outcome durable-field table (on abandonment nothing
raw survives) — retained is not eternal (Spec §11.3 `evidence`, F.2(a)).

#### Scenario: Partial tamper verdict

- **WHEN** `passportDataNotTampered` is true but a DG listed in the SOD was
  never read
- **THEN** the app records coverage honestly from DG-state classification
  (e.g. "DG1 verified; DG11 not read"), never implying the whole LDS was
  checked.

### Requirement: Raw evidence boundary for the enrolment prover

The F.2 prover must prove to a **remote** verifier that committed attributes
came from the signed data groups; a parsed name and a hash-match verdict are
local impressions, not prover inputs — the current module returns a projected
result (parsed fields; raw bytes consumed inside native PA). The app and module
SHALL therefore cooperate through a session-scoped `PassportEvidenceHandle`
(module extension, Phase 1) exposing exactly: raw EF.SOD DER; raw bytes of
every DG actually read plus SOD-claimed and recomputed hash per group;
**authenticated AA public-key material — DG15 read in the same session and
bound through the same SOD hash chain** — for profiles that perform AA, so
the F.2(b) key↔document link is provable, not asserted; negotiated session
mode (`pace`/`bac`/`none` — `none` real at the pin: Android with a readable `EF.COM` after failed PACE) and key-derivation parameters; per-group read state; and
CS-certificate chain material — encrypted at rest, lifetime = enrolment
session, destroyed or demoted to the parsed verdict record when the registry
accepts the proof, **and on any terminal exit — user cancellation, registry
refusal, abandonment — deleted within a bounded expiry that survives restart
(a persisted deadline enforced at boot, never an open-ended retention); DG2
portrait bytes, when present, follow the same deletion rule**. **Deleting the
handle is not deleting its copies:** the retained `verification` object (the
"Chip read" requirement) embeds `securityObject.sod` — the exact SOD DER in
base64 — so **durable fields per terminal outcome are normative**: on
abandonment/refusal/cancelled+expired, **no raw or base64 SOD, DG bytes, or
portrait left by that abandoned read may persist unconsented in ANY store**
(evidence cache, enrollment journal, key-value state), excepting only the
byte-identical copies a COMPLETED credential owns per the terminal-outcome
table — the byte-value sweep whitelists exactly those enumerated copies and
nothing else — only the parsed verdict record (booleans, group states,
error codes, document-number-free); on registry success with a consented
credential, only the fields that credential's evidence contract names may
survive, enumerated in the same table. The boot-time scrubber enforces the
table across all persisted stores, not only the handle directory (round 4).
**Terminal-outcome durable-field table (normative):**

| Terminal outcome | raw/base64 SOD | DG bytes | DG2 portrait | parsed verdict record | credential-owned revalidation bundle |
|---|---|---|---|---|---|
| Registry success + consented credential | session copy deleted | deleted except disclosed-group bytes, DG14 and DG15 inside the bundle (Requirement: Chip evidence on the device) | deleted unless face-check consented it or the holder chose to keep it as the card photo (Requirement: Card photo on the device) | retained (verdict booleans/codes only — NOT the `tag`: C.4 records the tag ONCE, in the registry-side registration record; the wallet keeps no durable copy, plaintext or encrypted) | **retained** — removed with the credential, when a newer credential's bundle replaces it (one at a time), or with the wallet |
| User cancelled / abandoned read | session copies deleted in all stores; the credential-owned bundle copy of an EARLIER completed read survives its own deletion rule | deleted (same exemption) | deleted | retained (booleans + codes only) | untouched — belongs to the completed credential |
| Registry refusal | deleted | deleted | deleted | retained with refusal code | n/a |
| Orphaned past boot deadline | deleted on boot | deleted | deleted | **parsed verdict record survives** (booleans + codes); raw-evidence deadline fields cleared | untouched |

The handle
MUST NOT be readable by
feature code outside `core/passport` + `core/zk` witness assembly, MUST NOT
cross the network except inside the sealed proof, and MUST enumerate its
supported fields in a machine-readable manifest. Until the extension ships,
enrolment with remote-verifiable attribute commitments is **unavailable** (not
degraded): parsed fields alone MAY serve the local verdict record, `n`, and
Phase-0 linkable encodings only.

#### Scenario: AA key must match the document

- **WHEN** a handle is built from a synthetic document (a) with its own DG15
  and (b) with DG15 swapped for another document's AA key while every other
  byte and hash stays consistent from the caller's view
- **THEN** (a) the F.2 proof binds the AA public key to the same SOD and
  verifies; (b) proof building or verification fails at the SOD↔DG15 binding
  check — a mismatched key never yields an accepted freshness claim.

#### Scenario: Orphaned handle expires across restart — copies too

- **WHEN** the holder abandons an enrolment mid-session, the app is killed,
  and the device restarts after the handle's persisted deadline; the
  inspection tool then sweeps **every persisted enrollment record, cache,
  and key-value store** for the fixture SOD — raw DER and base64 — and for
  DG2 portrait bytes, excluding by prior enumeration the copies the
  completed credential owns
- **THEN** zero **unconsented** occurrences remain (including any
  `verification.securityObject.sod` copy inside a retained evidence object
  that was not itself consented into a credential); the single exemption is
  evidence a COMPLETED credential legitimately owns — a self-issued Tier-1
  credential's revalidation bundle (DSC→CSCA chain, SOD, DG hashes plus the
  authenticated disclosed-group bytes, per the credentials spec, and where the
  chip has them DG14, DG15 and the Active Authentication challenge, its
  binding and the chip's signature — Requirement: Chip evidence on the
  device) may retain
  the byte-identical SOD a later read would also have produced, and must be enumerated in the terminal-outcome table
  and removed with that credential, never silently — the allowed verdict
  fields of the terminal-outcome table are still present and usable, and an
  interrupted-then-resumed enrolment rebuilds the handle from a fresh read.

#### Scenario: Both platforms, same synthetic document

- **WHEN** Android and iOS read a synthetic document containing additional
  DG11 fields
- **THEN** both handles expose byte-identical DG11/SOD bytes, and the F.2 proof
  built from either passes the shared corpus vector.

#### Scenario: Mutation breaks the proof

- **WHEN** a committed attribute in the handle's DG bytes is changed by one
  byte before proofing
- **THEN** verification at the registry fails — the relation rides on the
  bytes, not the verdict.

### Requirement: Data-group state discipline — five states, not two

Android's optional-file helper catches exceptions and returns `null`, so an
absent group and an interrupted read can reach the caller identically. The
app SHALL classify every data group named in the SOD as `advertised` (hash
present in SOD) / `read` / `verified` (read ∧ recomputed hash matches SOD) /
`unavailable` (not advertised) / `failed` (advertised, read interrupted or hash
mismatch) — via a per-group status extension on the module result — and MUST
derive UI coverage text, claim availability, and the enrolment coverage record
from that classification alone. A document advertising DG11 MUST NOT yield any
DG11-derived claim after a `failed` read: retry first, then reduce declared
coverage explicitly.

#### Scenario: Interrupted DG11 says so

- **WHEN** `passportDataNotTampered` is true but DG11's state is `failed`
- **THEN** the app reports "DG1 verified; DG11 read failed — retry" naming the
  group, never "DG1, DG11 verified", and blocks DG11-sourced claims (full-date
  birth date) until a clean read.

#### Scenario: Physical interruption test

- **WHEN** the chip leaves the field after mandatory DG1/SOD reads but during
  DG11, on a physical Android device
- **THEN** the test record shows DG11 = `failed` (not `unavailable`) and the
  retry path recovers it.

### Requirement: Trust-root currency — signed lists, version policy, rollback

Master-list handling SHALL combine: a bundled snapshot at build time (offline
default and fallback); runtime fetch of a signed ICAO `.ml` adopted ONLY after
`verifyMasterList(path)` reports `signed === true` (a PEM bundle served over
the network would make the server a trust anchor — refuse); an unreadable or
failed list raises `PA_FAILED` without silent fallback; a **published
trust-root version policy** — minimum list version/date, maximum accepted
staleness, and offline-expiry behaviour after which PA-sensitive operations
degrade explicitly rather than quietly trust stale roots; an explicit rollback
policy (a fetched list older than the adopted one is accepted only where the
policy allows, never implicitly); and a certificate-count sanity check.
Sanity-count alone is insufficient: an older, genuinely signed list with a
plausible count MUST be rejected by the version policy (Spec §12 trust-root
governance). The module reports signature validity and a certificate count —
**not** which signed release is newer — and the ICAO `CscaMasterList` body
carries a single defined format version, `CscaMasterListVersion ::= INTEGER
{v0(0)}` (ICAO Doc 9303 Part 12 §9.2 "ASN.1 Master List Specification": every genuine list is `v0`; the outer
CMS `SignedData` is version v3, a **different** value; a deployment's release
label a third): release order is NOT derivable from the list's ASN.1 content,
and the CMS `signingTime` sits outside the encapsulated list. Fixtures MUST
use real-format bytes (v0 list, v3 CMS) — a parser certified against a `v1`
bodied list proves nothing.

The distribution manifest is an owned artifact: the project names its owner
per trust source and ships a signed real-format CMS/list/manifest triple in
the corpus. The wallet MUST therefore order releases by that **authenticated
distribution manifest**, named in a pinned trust-source config (the CSCA distribution
endpoint's own signed release record: `releaseTime` + `signerCertId` + the
SHA-256 of the exact `.ml` bytes), verify that manifest's signature against
the pinned source trust anchor, bind its effective version to
`(releaseTime, sha256(listBytes))`, persist list bytes and that bound version
atomically, and on refusal keep the **last adopted** list in force (falling
back to the bundled snapshot only when nothing has ever been adopted).
**Equal `releaseTime` with different digests** — the choice is
indeterminate: refuse the newer-arriving one and keep the adopted list,
surfacing the conflict; **signer rollover** is handled by pinning the source
trust anchor, not individual signing certs; an **unavailable update source**
keeps the last adopted list until its offline-expiry bound.

#### Scenario: Rollback cannot regress an adopted list

- **WHEN** the device ships with bundled list release L1, has adopted L3
  (per its authenticated manifest `releaseTime`), and is then served a
  genuinely signed but older-release-time L2 whose encapsulated
  `CscaMasterList` version is `v0` like every other list
- **THEN** adoption is refused by manifest ordering (not by the constant
  ASN.1 version or the certificate count), **L3 remains the effective trust
  set** (not the bundled L1), and a restart keeps L3 effective

#### Scenario: First adoption, conflict, and signer rollover on real bytes

- **WHEN** the suite runs corpus CMS/list/manifest triples through first
  adoption against the bundled release floor, a valid older release, an
  equal-time conflicting digest, and an authorized signer rollover
- **THEN** each yields its named effective trust set or refusal, computed
  over real-format bytes (`v0` list, `v3` CMS), the rollover case succeeding
  under the pinned source trust anchor with a changed signing certificate.

#### Scenario: Indeterminate equal-release-time conflict

- **WHEN** two correctly signed lists with the **same** manifest
  `releaseTime` but different SHA-256 digests are offered in succession
- **THEN** the second is refused as `trustRootConflict`, the already-adopted
  list stays effective, and the conflict is surfaced in Settings rather than
  resolved by a coin flip

#### Scenario: Offline expiry of the adopted list

- **WHEN** the adopted v3 passes its offline-expiry bound with no network
- **THEN** PA-sensitive operations degrade per the published policy (explicit
  stale-root state surfaced in Settings with the counter), and each case —
  v1→v3 accept, v2 refuse, restart, expiry — has a named effective trust set
  or refusal in the test matrix.

#### Scenario: Fresh CSCA after release

- **WHEN** a document's CSCA postdates the bundled snapshot
- **THEN** the app prompts/uses a signed-list refresh and, failing that, tells
  the holder the issuing state is not yet trusted (`E_PA_TRUST`), not that the
  passport is fake.

### Requirement: Nullifier from module evidence

`n` SHALL be computed by the circuit-pinned `H_n` (spec 3) over the §8.4
inputs: the chip-stored document number, the DG1-sourced MRZ fields and the
hash of the SOD. **OPEN (G.7, G.R8): their byte canonicalisation is not
pinned.** The encoding below is this pack's proposal pending the circuit pin,
not a normative input; where the circuit bundle canonicalises differently, the
bundle governs. Proposed: `H_n(LP(docNumber) ‖ LP(mrzNormalized) ‖
LP(SHA-256(sodBytes)))` where `mrzNormalized` is a **canonical encoding of the DG1-sourced
fields** — never a camera-MRZ string and never a platform rendering:
`LP(docCode) ‖ LP(nationality) ‖ LP(surname) ‖ LP(givenNames) ‖
LP(docNumber) ‖ LP(dobDigits) ‖ LP(sexCode) ‖ LP(expiryDigits)`, each field
parsed from the chip's **SOD-authenticated DG1** after Passive
Authentication, UTF-8, `<` filler stripped from field ends — because the
pinned `findMrz` accepts a scan of the MRZ's second line alone (returns
`valid: true` with empty names), two "valid" camera parses of one passport
yield different name fields; DG1 removes that entire class. The scanned MRZ
feeds the session-authentication key — BAC **and**, at the pin, PACE
(Android passes the scanned credentials to `doPACE`; NFCPassportReader 2.3.1
calls `doPACE(mrzKey:)`, so a PACE-only session that never runs BAC still
rests on the scan) — plus a cross-check against DG1 limited to fields the
OCR actually observed: an unobserved (all-filler) field is not a mismatch,
and any observed field disagreeing with DG1 after normalization is
`E_MRZ_DG1_MISMATCH`, never a silent pick — because the pinned surfaces render
differently (Android's jmrtd `MRZInfo.toString()` at the pinned 0.7.18 emits each 44-char line LF-terminated — a 90-byte string, not an 89-byte join; iOS returns the raw 88-char parsed string), so any formula keyed on the
printable MRZ would hash two different byte strings for the same document
across OSes. `docNumber` is the chip-stored document number; raw SOD bytes
enter only as the SHA-256 digest from
`verification.securityObject.sod` (base64 DER decoded), under the
circuit-pinned `H_n` (spec 3). Because the signed LDS Security Object
contains `dataGroupHashes` for every data group the issuer wrote — DG2
included — the portrait's **raw bytes are never added** to `n`, while its
issuer-fixed digest inside the SOD does reach `n` through the SOD hash; this
is intended, since the SOD bytes are identical on every reader regardless of
which groups a phone actually decodes, so `n` stays stable whether or not
the portrait is read. `includeImages` MUST stay off unless the holder chose to
keep the card photo (Requirement: Card photo on the device) (Spec §8.4).

#### Scenario: Portrait consent does not shift the nullifier

- **WHEN** one phone reads with `includeImages` off and another reads the same
  passport with the card photo kept
- **THEN** both compute the same SOD bytes and the same `n`, and the kept
  portrait is stored only under its own consent

#### Scenario: Deterministic across devices

- **WHEN** two phones read the same passport under identical pinned `H_n`
- **THEN** both SODs are byte-identical and the derived `n` matches, while a
  photo of the data page yields no computable `n` (no SOD).

#### Scenario: Platform MRZ rendering never reaches the hash

- **WHEN** the same TD3 passport is read three ways — Android
  (`mrzInfo.toString()`), iOS (raw parsed MRZ), and a camera pre-scan of
  the MRZ's **second line alone** (pinned `findMrz`: `valid: true`, names
  empty), each fed both through the naive string formula and through the
  DG1-sourced encoding (proposed until the circuit pin)
- **THEN** the naive formula yields three different `n` (90-byte Android
  render — each 44-char line LF-terminated —, 88-byte iOS string, and the
  partial scan whose names are empty),
  while the DG1-sourced encoding yields one `n` in all three runs — the
  partial scan passes the observed-fields-only cross-check because its
  unobserved name fields are filler, not disagreement — and the vector
  corpus names all three renderings plus their byte lengths

### Requirement: Birth-date provenance and century resolution

The module's date helper cannot distinguish a 1926 from a 2026 birth from the
two-digit MRZ year, and Android surfaces the MRZ date even when DG11 carries a
full date. **Availability at the pinned reader revision is explicit:**
Android returns `mrzInfo.dateOfBirth` (MRZ-derived, six digits) and the iOS
bridge exports a six-digit date — neither exposes the DG11 **eight-digit**
full date today, and a verified-DG11 group flag establishes group integrity
but not the presence or value of that field. The app SHALL prefer the DG11
full birth date when its state is `verified` **and** the reader surface
provides it (extension task 3.11: return a nullable, authenticated full date
with field provenance); until that lands, the full-date positive is a
declared-unavailable capability, not a silent MRZ substitution. An MRZ-only
date is an ambiguous provenance and MUST be recorded as such; under the **v1
policy** (spec 3 date representation) age predicates over ambiguous
provenance report `predicate-unavailable` — the earlier "true for every
candidate" conservative-positive wording is retired until the G.R4 interval
construction is pinned and declared. Date encoding into credential messages
is fixed by the derivation table (spec 3): the offset day-count `enc(D)`
(ISO-8601 civil date → UTC day → `daysSince1850-01-01 + 1` ≡
`unixDays + 43,830`), defined over 1850-01-01..2100-12-31; an authenticated
pre-1970 date therefore encodes positively and comparably.

#### Scenario: DG11 date handling per platform, three states

- **WHEN** on both platforms the suite reads (a) a document with DG11 full
  date 1926-01-01, (b) a document whose verified DG11 carries no birth-date
  field, and (c) a document whose DG11 read ends `failed`
- **THEN** (a) with the 3.11 extension yields the authenticated full date
  (`enc` 27,759, provenance DG11) and without it yields the MRZ-ambiguous
  record with `predicate-unavailable` — never a six-digit guess presented
  as a full date; (b) yields an explicit absent-field record, predicates
  unavailable; (c) is classified `failed` (not absent) and requires a
  re-read, with a claim derived from it refused.

#### Scenario: Centenarian or infant — MRZ-only is unprovable

- **WHEN** two MRZ-only reads both carry birth digits "260101" (candidate
  years 1926 and 2026) and the verifier reference date is 2026-11-26, with
  the predicate `age_over_65`
- **THEN** BOTH holders get `predicate-unavailable` — the 1926 candidate
  qualifies, the 2026 candidate does not, and identical authenticated
  evidence must yield identical conservative outcomes; and a third case with
  a **verified DG11 full date 1926-01-01** proves `age_over_65` (encoding
  27,759 under the offset day-count — representable and ordered; spec 3
  date vectors). The harness
  runs all three on both platforms.

#### Scenario: Threshold and leap-day edges

- **WHEN** births on the day before/at/after the predicate threshold, and
  Feb-29 births, are evaluated against a verifier reference date under the
  admissible reference-date policy (`zk-presentations`)
- **THEN** predicate results match the corpus vectors on both OSes, with the
  inclusive cutoff defined in the zk spec and the leap-day convention fixed
  by the derivation table (Feb-29 birthdays: anniversary resolves to Mar-01
  in non-leap reference years).

### Requirement: BAC/PACE-attempted today; remote AA and mode reporting are module extensions

BAC (and Android's PACE-then-BAC negotiation) is the conformant baseline at
`14e4966`; Active Authentication SHALL be delivered as extensions to
`expo-nfc-passport-reader` (same TS surface + native modules), with AA taking a
caller-supplied challenge so the wallet can sign the registry challenge
(Spec F.2(b)) over its specified encoding, using `useExtendedMode` where AA
responses exceed 256 bytes; the app MUST NOT introduce a second NFC stack
(Spec §12, §13.8 honesty).

#### Scenario: AA not yet on this chip path

- **WHEN** the running module build lacks AA
- **THEN** enrolment proceeds only at `chipFreshness: none`,
  `uniqueness: none` labelling per the capability matrix, and AA-requiring RP
  requests are refused with `E_AA_UNSUPPORTED`.

### Requirement: Passive-authentication-only honesty

Where AA is unavailable, a passive read MUST still yield authenticated
document data, and MUST additionally yield the deterministic tag only where
the pinned `PRF_n` circuit bundle is present; in builds without it (the
local-only completion profile) the read completes with `tag` unset and
dedupe deferred per the completion matrix, and claims nothing about
live-chip possession. Wallet-simulable Chip Authentication transcripts are
rejected as remote evidence — they perform neither Active Authentication nor
can their local checks be relied on remotely. Note the pinned iOS wrapper
sets neither `skipPACE` nor `skipCA`, so NFCPassportReader 2.3.1 defaults
MAY attempt PACE and local Chip Authentication on DG14-capable documents —
the app MUST record supported, attempted, and **negotiated** modes
separately **to the extent the pinned module reports them: `PassportResult`
at `14e4966` carries no mode field (Android keeps `usedPace` internal; iOS
exposes none), so the P0 record MUST say `negotiated: not-reported` instead
of inferring a mode, and the definitive negotiated field arrives with the
P1 evidence-handle extension (task 3.6)**. Any locally observed CA success
still confers `chipFreshness: none` remotely (Spec §12, F.2(b)).

From reader `549cd47` the module reports the negotiated mode
(`accessControl`: `PACE`, `BAC` or `none`), the Chip Authentication result,
raw DG11/DG14/DG15, and Active Authentication over a caller-supplied challenge
(`activeAuthChallenge`, or `authenticateChip` for a read without DG1/DG2). The
wallet records these with the credential (Requirement: Chip evidence on the
device). An AA signature over a challenge the wallet derived itself is
evidence the holder can show, not registry evidence: until the registry or
certifier supplies the challenge, the registry-facing assurance stays
`chipFreshness: none`.

#### Scenario: Cloned chip caveat surfaced

- **WHEN** the enrolment summary renders a BAC/PA-only read
- **THEN** it states a cloned chip is not detected at this profile, mirroring
  the module's documented limitation.

#### Scenario: iOS attempts PACE and local CA — recorded, not assumed

- **WHEN** a PACE-capable document and a BAC-only document are each read on
  iOS at the pinned pod version
- **THEN** the session record names supported modes and the attempted-mode
  **policy** from configuration — per-session attempt history is impossible
  at the pin (identical configuration can reach BAC after PACE failure OR
  after a successful PACE followed by failed Chip Authentication — the iOS
  wrapper re-establishes BAC in that path — and `PassportResult` reports
  neither history nor mode) and joins with task 3.6 — and `negotiated: not-reported` at the pinned revision
  (PACE-capable documents MAY negotiate PACE and show local CA behavior
  because the wrapper does not skip them; BAC-only documents fall back to
  BAC), both paths complete, and the registry-facing assurance stays
  `chipFreshness: none` on every path — local CA is never reported as
  remote AA evidence; the definitive negotiated field is asserted only after
  task 3.6 lands.

### Requirement: Session robustness parameters, per OS

The app SHALL configure read robustness explicitly and per OS:
`maxReadAmount` — the app sets it EXPLICITLY per OS rather than trusting a
default: at the pin, omitting the option on Android yields jmrtd's
`DEFAULT_MAX_BLOCKSIZE` = **224** (not 256; 256 is only its separate
`NORMAL_MAX_TRANCEIVE_LENGTH` constant), and the iOS wrapper drops to 160
bytes on chips that refuse the larger read — documented behaviour; release records log the
CONFIGURED per-platform value — at the pin `PassportResult` reports neither
the final effective block size nor a fallback event, so the iOS 160-byte
internal fallback is invisible to runtime logging; effective-size outcomes
are established by measurement in test builds and join the task-3.6 handle,
and Android tuning claims MUST be measured, not inherited),
`timeoutMs` Android-enforced (iOS surfaces its session timeout as the same
`TIMEOUT` code), one read in flight (`BUSY` guarded in UI), and `TAG_LOST`
handled by clean restart without persisting partial groups. Release records
carry a **negotiated-mode/result matrix per OS and device class** (PACE/BAC/
none,
chunk size, DG coverage) built from the task-3.6 negotiated field — builds
without that field publish `mode: not-reported` rows rather than dropping
them — replacing any single "module supports" claim.

#### Scenario: Slow chip on Android

- **WHEN** a large DG2 read approaches session limits on a named Android class
- **THEN** the measured outcome (success path, chunk size, retries) lands in
  the matrix; telemetry records the compat path without PII.

### Requirement: Currency claims limited to read-time

The app MUST represent Tier-1 evidence as "authentic at read time" unless it
names a live lost/stolen signal (e.g. INTERPOL SLTD via a named access route);
absence of revocation checking MUST be visible in the assurance text (Spec §12).

#### Scenario: No SLTD access

- **WHEN** the deployment has no lost/stolen feed
- **THEN** UI and exported evidence say "authentic at read time", never
  "valid passport".

### Requirement: Biometric demonstration stays a demonstration

If the optional liveness/face-match is enabled (pattern: the module example
app's on-device demo), it SHALL be on-device only, self-asserted in the record,
and MUST NOT alter `n`, the verdicts, or any RP-facing assurance claim
(Spec §12, §15.2).

The wallet's face check follows this. It is opt-in, and offered only in
development and test builds until its match bands are calibrated on consented
pairs; production builds count as test builds while they go to internal
testers only. A build distributed beyond internal testers (an App Store or Play release, external TestFlight testing, which goes through Beta App Review, or a Play closed, open or production track) MUST NOT offer it until the bands
are calibrated. It runs either after the read, against the DG2 portrait just read, or
later, against the card photo (Requirement: Card photo on the device). It
needs a portrait, so it is offered only when the holder chose to keep the card
photo; it never causes DG2 to be read on its own. An active liveness run (randomised challenges) comes first, then a comparison of
the live face with that portrait, both on the device. The selfie and every
derived image are deleted once compared; no image or embedding is stored or
transmitted. Only the outcome (liveness passed; match, no match or
inconclusive; the score; which portrait; the date) is kept, sealed like the
card photo and tied to the credential's serial number, and it is removed with
the card photo's removal rules. The document screen shows it as checked on the
device; the credential's level and every verdict stay as they were. Should the
check ever become a requirement for issuance, only the run after the read
counts.

#### Scenario: Face check off by default

- **WHEN** enrolment runs with defaults
- **THEN** no face check runs and no portrait is used for matching; the
  portrait is read only if the holder chose to keep the card photo
  (Requirement: Card photo on the device), and the flow is otherwise unchanged
  from a pure-data enrolment.

#### Scenario: Face check result changes no claim

- **WHEN** the holder runs the face check and it reports a match
- **THEN** the outcome is stored with the credential and shown as checked on
  the device, and the credential's level, `n`, the verdicts and everything a
  relying party sees are unchanged.

### Requirement: Card photo on the device

The card photo is the holder's choice: the wallet SHALL ask once, before the
first chip read, whether to keep the passport photo on the phone for the
identity card, and SHALL let the holder change the answer in Settings. Until
the holder says yes, DG2 is not read (`includeImages` off). Turning it off in
Settings removes the kept photo at once and stops later reads taking DG2;
deleting the wallet from the device forgets the answer, so a new wallet asks
again. When the holder chose to keep it and a credential is issued from a read
that included DG2, the wallet SHALL keep the portrait to show on the identity
card, and only for that:
on the device only, sealed under the wallet state key, bound to that
credential's serial number, never transmitted, never logged, and never an
input to `n`, the verdicts or any assurance claim. Its one other use is the
opt-in, on-device face check (Requirement: Biometric demonstration stays a
demonstration), which compares against it and keeps only the outcome. The read screen
SHALL tell the holder the photo is kept on the phone and can be turned off in
Settings. One photo is kept at a time: a newer credential's replaces it, and
a newer credential read without a portrait removes it. It SHALL be removed by
turning it off in Settings, by deleting the wallet from the device, and by
replacing the wallet with a different one. A cancelled, abandoned, refused or
failed enrolment keeps no portrait (terminal-outcome table).

#### Scenario: Kept only once the credential exists

- **WHEN** a read with a portrait is abandoned before issuance, and another
  read of the same passport completes with an issued credential
- **THEN** no portrait from the abandoned read persists, and the completed
  one is stored sealed and shows on the card for that credential only.

#### Scenario: Holder declines, or turns it off

- **WHEN** the holder answers no before the first read, or later turns the
  photo off in Settings
- **THEN** no read takes DG2 from then on, any sealed photo is gone (checked
  after the delete), and the card shows initials until the holder turns it
  on and a new read and issuance bring a photo back.

### Requirement: Chip evidence on the device

Once a credential is issued, the wallet SHALL keep what the chip proved on
that read, as that credential's revalidation bundle: on the device only,
sealed under the wallet state key, bound to the credential's serial number,
never logged, and never a field of the credential. It holds two parts:

- **This phone's findings**, for the document screen: the negotiated access
  control, the Chip Authentication result, the three Passive Authentication
  checks (SOD signature, data-group hashes, CSCA chain), the Active
  Authentication outcome (`verified`; `not-verified` when the signature was
  checked and failed; `unverifiable` for an EC key whose hash DG14 does not
  name, which is never guessed; `not-signed` when DG15 is present but the chip
  gave no signature on this read; `no-key` without DG15; only `not-verified`
  is shown as a failure), and,
  when the photo page was scanned rather than typed, which code-line fields
  the camera read and which of those disagree with DG1 (fields the camera
  did not observe are not compared; an unspecified sex compares equal whether
  written `<` or `X`, since the Android reader writes anything but M or F
  back as `<`). These convince the holder's phone only.
  A disagreement is recorded and shown as a failed check rather than blocking
  issuance: names carry no check digit, so a camera misread and a page that
  does not belong to the chip look the same here; `E_MRZ_DG1_MISMATCH` stays
  the enrolment-path error once the evidence handle lands.
- **Evidence a verifier can check again** without trusting the phone: the
  EF.SOD, the MRZ as the reader returns it (it names the document; on
  Android it is rebuilt from DG1's parsed fields, so it is not byte-exact DG1
  and cannot be hashed against the SOD: raw DG1 bytes are a reader follow-up),
  DG14 and DG15 when the chip has them, and, when the chip signed, the AA
  challenge, the chip's signature and the binding the challenge was derived
  from.

It MUST NOT hold DG11 (it can carry a personal number and an address), the
DG2 portrait (Requirement: Card photo on the device), or the `tag`. One bundle
is kept at a time: a newer credential's replaces it, and a newer credential
whose read carried no SOD removes it. It SHALL be removed by deleting the
wallet from the device and by replacing the wallet with a different one. A
cancelled, abandoned, refused or failed enrolment keeps none
(terminal-outcome table). Nothing in it is transmitted unless the holder
chooses to show it.

The AA challenge SHALL be bound to the wallet: the first 8 bytes of
`SHA-256(scheme ‖ 0x00 ‖ identityKey ‖ 0x00 ‖ timestamp)`, with `scheme` =
`assert-aa-v1` (UTF-8), `identityKey` the wallet's compressed identity key
(33 bytes) and `timestamp` the phone's ISO-8601 UTC time of the read (UTF-8).
The signature then shows the chip signed for that identity key. The timestamp
is the phone's claim, not proof of time: whoever holds the chip can sign any
timestamp. A later scheme MAY bind a block hash instead; the scheme name keeps
them apart. When the identity key cannot be read, the chip signs a random
challenge, the bundle records no binding, and the read proceeds.

#### Scenario: Kept only once the credential exists

- **WHEN** a read is abandoned before issuance, and another read of the same
  passport completes with an issued credential
- **THEN** no evidence from the abandoned read persists, and the completed
  read's bundle is stored sealed under that credential's serial.

#### Scenario: A verifier recomputes the challenge

- **WHEN** a verifier receives the bundle's SOD, DG15, AA challenge,
  signature and binding
- **THEN** it recomputes the challenge from the binding, checks DG15's hash
  against the SOD and the SOD against the CSCA, and verifies the signature
  with the DG15 key, without trusting the phone; a binding that does not
  recompute to the stored challenge is recorded as no binding.

#### Scenario: Document screen shows the chip's own results

- **WHEN** the holder opens a credential that has a bundle
- **THEN** the chip rows show the recorded access control, Chip
  Authentication and Active Authentication results, and a self-signed
  credential's Passive Authentication passes only when the CSCA chain was
  confirmed on the phone; a credential without a bundle shows what was known
  when it was issued and claims nothing more.
