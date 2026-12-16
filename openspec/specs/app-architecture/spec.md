# app-architecture Specification

## Purpose

Defines the React Native app skeleton the identity wallet plugs into: module
boundaries between the TypeScript `identity-core` SDK and the RN shell, native
bridges (NFC, camera, BLS12-381 JSI, SNARK prover), phase-gated feature flags,
the application error taxonomy, and telemetry rules that keep PII and
`n`-derived values off the wire (Spec §6, §21, §23, P12).

## Architecture

```mermaid
flowchart TB
  subgraph RN["apps/mobile (RN shell)"]
    NAV[Navigation + deep links<br/>haip-vp:// deep link, universal links, openid-vc, QR]
    SCR[Screens: enrol · present · devices · recovery · cdd · settings]
    SEC[security: Keychain/Keystore wrapper · custody profile · memory hygiene]
    NFB[Native: expo-nfc-passport-reader<br/>BAC · Passive Auth · SOD evidence<br/>+ camera OCR · JSI bls engine · SNARK prover]
  end
  subgraph CORE["packages/identity-core (pure TS, node-testable)"]
    KEYS[keys] --- PERSON[personhood] --- DID[did]
    PASS[passport proto] --- REG[registry client]
    CR[credentials] --- ZK[zk prover/verifier]
    T103[transport/brc103] --- T4VP[transport/oid4vp]
    PRIV[privacy: consent + receipts]
  end
  SCR --> NAV --> T103 & T4VP
  SCR --> REG & PASS & CR & PRIV
  PRIV --> ZK
  PASS --> NFB
  ZK --> NFB
  KEYS & CR & PRIV --> SEC
```

Rules of the layering:

- `identity-core` never imports `react-native` (platform services are injected:
  secure storage, NFC, camera, BLE/network, time source). This keeps the whole
  protocol stack testable in Node with the conformance vectors.
- Only `security` and `platform` touch Keychain/Keystore; screens never see raw
  secret bytes — they pass opaque `SecretHandle` objects into core.
- Only `core/zk` + the JSI native module hold BLS point/scalar maths; nothing
  else re-implements hash-to-curve or scalar reduction.

## Requirements

### Requirement: SDK/shell separation

The protocol stack SHALL live in `packages/identity-core` as pure TypeScript
(strict mode) with all platform capabilities injected as interfaces, so every
protocol behaviour is testable in Node without a simulator.

#### Scenario: Core runs headless

- **WHEN** the conformance runner executes in plain Node against `identity-core`
- **THEN** enrolment, presentation, and DID flows complete with a software
  storage adapter and a recorded NFC transcript fixture, with no RN imports
  resolved.

### Requirement: Phase-gated capabilities

Every Spec §23 Phase-1 capability (BBS presentations, device-allowlist proofs,
handover, AA-backed enrolment) SHALL sit behind a build/runtime flag
(`phase1.enabled`) surfaced in Settings as a capability declaration, and the
app MUST NOT describe any capability as "unlinkable" while Phase-1 is off. A
runtime switch may **disable** a qualified capability but can never **grant**
one: a build qualifies a capability only when the release pipeline has
recorded, for that exact build, the reviewed suite/corpus revision tested, the
supported-document matrix revision, an independent audit scope covering it,
and its benchmark results (review finding 2).

#### Scenario: Phase 0 unlinkable request honours the mode taxonomy

- **WHEN** `phase1.enabled` is false and a verifier requests a presentation
- **THEN** a `zk-unlinkable` **required** request ends with
  `E_PHASE_UNSUPPORTED` and zero bytes presented; an **either-mode** request
  may serve the declared linkable fallback with the consent sheet naming it
  (spec 10, mode taxonomy); no UI or share text claims unlinkability.

#### Scenario: Release job refuses unqualified enablement

- **WHEN** the release job runs with (a) a mock verifier only, (b) no audit
  artifact, and (c) a suite revision newer than the pinned audit
- **THEN** all three configurations fail the job, and no capability may set
  `phase1.enabled=true` in the resulting build.

#### Scenario: Capability declaration

- **WHEN** a BRC-103 verifier probes the wallet's capabilities
- **THEN** the response enumerates implemented modes only (e.g.
  `linkable-sdjwt`, `brc52-keyring`) and omits `zk-presentation` until Phase-1,
  and it flags every BRC-103 surface, `brc52-keyring` over BRC-103 included,
  as unavailable for interoperable use until the handshake-binding encoding
  is pinned (`presentation-brc103`).

### Requirement: Custody profile declaration

The app SHALL be built against exactly one declared custody profile (Spec §8.11,
baseline *software with hardware wrapping*), and MUST state on a Settings screen
what that does and does not guarantee (secrets materialize in app memory during
use; not non-exportable; hardware execution only where a named, demonstrated
API exists).

#### Scenario: No hardware claiming

- **WHEN** the device offers only OS-wrapped storage (e.g. Apple Secure Enclave
  with P-256 only)
- **THEN** the app reports the software-with-hardware-wrapping profile and MUST
  NOT describe secp256k1/BLS operations as running in hardware.

### Requirement: Deep link and QR intake

The app SHALL accept presentation requests via the `haip-vp://` deep-link
scheme (HAIP §5.1; bare `haip://` only on a named ecosystem agreement),
HTTPS universal / app links carrying OpenID4VP requests, and QR codes
carrying a request URI or an inline request — **delivery mode is bound to the
selected profile**: the HAIP-reliant presentation profile requires delivery by
reference (`request_uri`) and MUST refuse an inline request object, while an
inline request is accepted only by flows whose selected profile explicitly
permits it — and the app MUST validate request authenticity before
disclosing (Spec §14.2, HAIP §5.1).

#### Scenario: Inline request refused on the HAIP profile

- **WHEN** a QR carries a fully signed inline OID4VP request while the
  selected profile is the HAIP-reliant by-reference flow
- **THEN** the app refuses with `E_DELIVERY_MODE` before showing consent — a
  valid signature does not re-admit a delivery mode the profile excluded

#### Scenario: Cross-device QR

- **WHEN** the holder scans a verifier QR containing an OID4VP request URI
- **THEN** the app fetches and validates the signed request, then shows the
  consent sheet; an unsigned or mismatched-audience request is refused with a
  named error (`E_RP_AUTH`).

### Requirement: Application error taxonomy

All user-visible failures SHALL map to a stable error code table defined in one
module. Minimum codes: `E_NFC_INTERRUPTED`, `E_PACE_FAILED`, `E_PA_TRUST`,
`E_AA_UNSUPPORTED`, `E_CHALLENGE_EXPIRED`, `E_TAG_COLLISION`, `E_PROOF_INVALID`,
`E_STATE_STALE`, `E_DEVICE_REVOKED`, `E_RP_AUTH`, `E_CONSENT_DECLINED`,
`E_STORAGE_LOCKED`, `E_BACKUP_MISSING`, `E_PHASE_UNSUPPORTED`.

Chip-layer failures SHALL be mapped from `expo-nfc-passport-reader`'s
`NfcPassportReaderErrorCode` exhaustively: `INVALID_MRZ_KEY` → re-scan guidance
(chip rejected the derived key — usually a mistyped MRZ, not a forgery),
`INVALID_BAC_KEY` → pre-session input error, `TAG_LOST`/`TIMEOUT` /
`USER_CANCELED`/`NFC_DISABLED`/`NFC_UNSUPPORTED`/`BUSY` → distinct NFC guidance
screens, `PA_FAILED` → trust/master-list handling (`E_PA_TRUST`), `READ_FAILED`
→ generic with diagnostics attached. The mapping table MUST be exhaustive over
the enum and covered by a type-level test so a new upstream code cannot be
silently unhandled (spec 5).

#### Scenario: Upstream enum extended

- **WHEN** `expo-nfc-passport-reader` adds a new error code and the app updates
- **THEN** the type-level exhaustiveness test fails CI until the mapping and
  user-facing copy for the new code are added.

#### Scenario: NFC lifted mid-read

- **WHEN** the passport leaves the field during a chip read
- **THEN** the app shows `E_NFC_INTERRUPTED` with retry guidance and never
  persists partial DG/SOD data outside the session buffer.

### Requirement: Telemetry and log scrubbing

Telemetry and crash reports SHALL be free of PII, `n`-derived values, root DID,
`s`, credential serials, raw proof bytes, and full MRZ content; analytics events
identify sessions only by ephemeral local ids (Spec §20.5, P12).

#### Scenario: Log line audit

- **WHEN** a debug log line would contain a passport document number
- **THEN** the scrubbing layer replaces it with `docNo:***NNN` (last 3 chars)
  and no analytics payload ever contains `tag` or `pid` paired with the device
  install id across two RPs.

### Requirement: Time and clock safety

Where freshness matters (accumulator state age, proof validity, challenge
expiry) the app SHALL use monotonic elapsed time plus server-time offset
estimation for wall-clock values, and MUST NOT trust the device clock alone for
consent-visible expiry (Spec G.R5).

#### Scenario: Skewed device clock

- **WHEN** the device clock is 14 hours behind the last server-synced offset
- **THEN** challenge windows are evaluated against the corrected offset and the
  UI explains why an otherwise-valid request is refused.

### Requirement: Accessibility and localisation of consent copy

All consent, assurance, and refusal copy SHALL be localisable (i18n table, no
hard-coded prose in components) and readable at the platform minimum font size;
consent decisions MUST be reachable by screen readers with the RP identity,
requested predicates, purpose, and retention each announced (Spec §15.1).

#### Scenario: Screen-reader consent

- **WHEN** a screen-reader user opens an over-18 presentation sheet
- **THEN** RP name/accreditation, predicate `age_over_18`, purpose, retention,
  and Allow/Deny are announced in order, and Deny completes the flow with
  `E_CONSENT_DECLINED` and zero bytes disclosed.
