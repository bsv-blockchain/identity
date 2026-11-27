# Project Context

## What this is

A **holder-side mobile identity wallet** implementing the BSV Unified Identity
proposal ([`../whitepaper.md`](../whitepaper.md), "Spec") and its technical
companion ([`../technical-whitepaper.md`](../technical-whitepaper.md), "Tech").
The app lets a person:

- hold a self-sovereign `did:bsv` root identity and its keys on-device;
- read their own passport (camera MRZ + NFC chip) and enrol at Tier 1 with no
  third-party proofing (Spec §12);
- hold BBS / SD-JWT VC / mdoc / BRC-52 credentials (Spec §11);
- present zero-knowledge proofs — "over 18, tier ≥ 1, unique enrolment" — to a
  BSV-native verifier over BRC-103 or to an eIDAS relying party over
  OpenID4VP/SIOP, receiving a per-relying-party pseudonym `pid` plus exactly
  the reveal set of `zk-presentations` (predicate truths, tier claim,
  `Q_RP`/session identifiers, issuer key under the selected BBS profile) and
  nothing beyond it (Spec §10, §14);
- manage devices, recover secrets, migrate the presentation secret `s`, and
  (optionally) participate in delegated CDD custody onboarding (Spec §8, §10.10).

The spec set in `specs/` is the **implementation contract**. Where this folder
and the whitepaper conflict, the whitepaper wins on protocol; these specs win on
product/app behaviour. Where a construction is marked *Open* in Spec G.7, the
app MUST treat it as a configurable parameter, not hard-code an assumption.

## Tech stack

- **Expo SDK 57 / React Native 0.86.2** (New Architecture), **TypeScript**
  strict mode — the pairing pinned by the reader module's own example app
  (`expo-nfc-passport-reader@14e4966`, `example/package.json`); exact versions
  frozen in the lockfile, never a floating range. Development builds only:
  `expo-nfc-passport-reader` needs CoreNFC/jmrtd, so **Expo Go and simulators
  never work for chip reads** — real hardware only.
- **State/routing:** React Navigation; feature-local state (Zustand or equivalent);
  deep links via `expo-linking` (`haip-vp://` per HAIP §5.1; bare `haip://`
  reserved pending ecosystem agreement; universal links, QR).
- **Crypto:**
  - secp256k1/BRC-42/BRC-103: the BSV TypeScript SDK (Spec §21.1) where it runs
    in RN; otherwise `@noble/curves` + local implementation with identical wire format.
  - BLS12-381 / BBS / hash-to-curve: JSI/TurboModule binding over a native
    implementation (`blst` or equivalent) with a WASM fallback for tests; MUST
    match the pinned CFRG drafts (Spec G.1, G.7). Pure-JS BLS is not acceptable
    for user-facing paths (perf, Spec §13.8).
  - Enrolment SNARK (Spec F.2, G.R8): on-device prover behind a native module
    interface; over the BLS12-381 scalar field; **MUST NOT** run remotely for
    Tier-1 enrolment (Spec §13.8 "Proving location").
- **NFC / chip:** the existing **`expo-nfc-passport-reader`** module
  (`../expo-nfc-passport-reader`, bsv-blockchain, pinned at revision
  `14e4966` until the AA/extension work lands) — iOS via NFCPassportReader/CoreNFC,
  Android via jmrtd over `IsoDep`. Negotiated-session reality at this revision:
  **Android attempts PACE — PACE derives its own key from the MRZ material
  with its own seed (ICAO 9303 Part 11 §9.7.3, `KDFπ(π) = KDF(f(π), 3)`; the pinned jmrtd API merely
  passes the `BACKey` container around, which does NOT make PACE's key
  BAC-derived) — and then BAC, and can skip BAC entirely when a plain
  `EF.COM` read succeeds after PACE fails, so a successful Android read may
  have negotiated neither mode; iOS attempts
  PACE where the wrapper's defaults reach it and falls back to BAC.** The iOS wrapper (NFCPassportReader 2.3.1) sets
  neither `skipPACE` nor `skipCA`, so it MAY negotiate PACE and MAY attempt
  local Chip Authentication on DG14-capable documents, falling back to BAC
  otherwise — the app MUST record supported, attempted, and negotiated modes
  separately and test PACE-capable and BAC-only documents on iOS. On-device
  Passive Authentication verdicts, SOD/DG-hash evidence, and signed CSCA
  master-list handling (`verifyMasterList`) ship today; **Active**
  Authentication (remote-verifiable, challenge-bound) is an extension of this
  module (Phase 1), not a second reader, and is distinct from iOS's local CA.
  Chunk-size behaviour is platform-specific (iOS wrapper documents a 256→160-byte
  fallback; Android uses jmrtd's default unless overridden) — releases publish a
  **negotiated-mode/result matrix per OS and device class**, not one "module
  supports" line. BAC satisfies Spec §12 ("PACE or BAC").
- **did:bsv:** the published **method v1.0 RC**
  ([spec](https://did-bsv.bsvb.net/spec/did-bsv/),
  [`bsv-blockchain/did-bsv`](https://github.com/bsv-blockchain/did-bsv)) is the
  wire contract: four transaction kinds, §3.5 signing rules, §6 resolution
  algorithm, §7 HTTP interface; its companion `vectors/` are the conformance
  anchor for producer/resolver behaviour. The unified profile (Spec App. B)
  is additive (method §8.3) — see the did-bsv capability for the one declared
  deviation (BLS12-381 device methods, open item G.7).
- **Camera/OCR:** MRZ read via `react-native-vision-camera` frame processor or
  native Document Scanner; OCR models stay on-device. Raw OCR text is fed to the
  module's `findMrz`/`parseMrz` helpers (check-digit validation + common misread
  repair) to produce the `bacKey`.
- **Secure storage:** iOS Keychain (`WhenPasscodeSetThisDeviceOnly`); Android
  hardware-backed Keystore + encrypted envelope storage. Custody profile
  declared per Spec §8.11; the baseline is *software with hardware wrapping*.
- **Biometrics:** local user verification gates secret unwrapping (Spec §8.8);
  P-256 passkeys NEVER substitute for a secp256k1 or BLS12-381 key. Optional
  liveness/face-match follows the module example's on-device demo pattern
  (self-asserted, never a verification decision).
- **Testing:** Jest + React Native Testing Library (unit/component), Maestro or
  Detox (E2E), plus a conformance-vector runner. The vector corpus is an
  **external deliverable owned by the protocol team** (Spec §21.2/App. E —
  "none has been produced"): pinned corpus revision, independently generated
  expected outputs, a companion Go runner, EUDI reference results. `did:bsv`
  producer/resolver vectors are an exception that exists today
  (`bsv-blockchain/did-bsv` `vectors/`). A green run of self-generated
  expectations is not conformance (conformance spec, "Corpus provenance and
  release evidence").

## Conventions

- Capability names in `specs/` are kebab-case and stable; requirement
  headings `### Requirement:` use RFC 2119 **SHALL/MUST**; every requirement
  has ≥1 `#### Scenario:` with **WHEN/THEN** bullets.
- Normative constants (tags, DSTs, field sizes) live in exactly one module,
  `core/constants/domainTags.ts` (Spec G.2's tag registry is the source).
  Retired tags are never reused (Spec C.4).
- Any value derived from the personhood nullifier `n` is radioactive: it MUST
  NOT appear in any presentation, log line, analytics event, crash report, or
  cache key visible to a relying party (Spec §8.4, §20.4).
- Proof bytes are never an identity handle: nothing may index, deduplicate, or
  key a cache on proof bytes (Spec §20.5).
- Phase gates: features carry a phase flag (Phase 0 / Phase 1, Spec §23). The
  app MUST NOT surface or advertise unlinkability claims before the Phase-1
  flag is on **and** the build is marked Phase-1 conformant.
- No plaintext PII on the network except a consented full-disclosure
  presentation (Spec P12). Nothing PII-shaped is ever written to disk unencrypted.

## Repo layout (target)

```
packages/identity-core/     # TypeScript SDK: keys, DID, credentials, ZK, transports
  src/constants/            # G.1/G.2 tags, DSTs, ciphersuite ids
  src/keys/                 # root, BRC-42/43, z_device/Q_RP, device d/D
  src/personhood/           # s, n, tag, pid (G.R3)
  src/did/                  # did:bsv ops (method §3 tx builder, §6 resolver client via §7 HTTP)
  src/credentials/          # G.2 credential model, SD-JWT/mdoc/BRC-52 encodings
  src/zk/                   # BBS engine iface, G.R1–R8 relations, prover/verifier
  src/registry/             # enrolment client, accumulator witness refresh (F.7)
  src/transport/brc103/     # BRC-103/104, WS, NFC
  src/transport/oid4vp/     # OID4VP/SIOP/HAIP, DCQL, WebAuthn pseudonyms
  src/privacy/              # consent engine, C.5 receipts
apps/mobile/                # Expo shell: screens, navigation, camera OCR, JSI crypto
  src/features/             # enroll, present, devices, recovery, cdd, settings
  src/security/             # keystore/keychain, custody profile, memory hygiene
  src/platform/             # deep links, QR, telemetry (scrubbed)
deps: expo-nfc-passport-reader  # NFC chip reads + Passive Authentication (local path/dev build)
```

## Command surface (expected, CI-compatible)

- `pnpm lint` / `pnpm typecheck` — tsc strict, eslint.
- `pnpm test` — Jest unit + component.
- `pnpm test:e2e` — Maestro flows (enrol, present, device revoke, recovery).
- `pnpm test:conformance` — vector runner against a **pinned corpus revision**
  (Spec §21.2 families) + the `did:bsv` companion vectors, reporting
  pass/fail/missing/skipped/unsupported separately.
- `pnpm bench:device` — proof/verify/memory benchmarks on named devices (Spec §13.8).
- `pnpm lint:docs` — parse every Mermaid block with the installed parser
  (graph-family headers must say `flowchart`, never `flowgraph`; sequence
  and state diagrams are allowed and normative where declared) and check
  every relative Markdown link from its containing file.
