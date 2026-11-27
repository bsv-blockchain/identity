# Change: build-rn-identity-wallet

## Why

The BSV Unified Identity proposal (Spec v0.3) is specified but has no holder-side
implementation. Ship the holder wallet as an Expo/React Native + TypeScript app
so a person can self-read a passport, hold BBS/SD-JWT/mdoc/BRC-52 credentials,
and make private, unlinkable, predicate-bearing presentations over BRC-103 and
OpenID4VP — starting at Phase 0 (Spec §23) with Phase-1 zero-knowledge
capabilities gated behind flags until the §21/§23 gates pass.

## What Changes

- New `apps/mobile` Expo app (development build — `expo-nfc-passport-reader`
  excludes Expo Go and simulators) with features: enroll, present, devices,
  recovery, cdd, settings.
- New `packages/identity-core` pure-TS SDK implementing keys, personhood,
  did:bsv, credentials, ZK, transports, privacy (module map in
  `openspec/project.md`).
- Adopt `expo-nfc-passport-reader` (../expo-nfc-passport-reader) as the chip
  layer: BAC session, on-device Passive Authentication verdicts, SOD/DG-hash
  evidence, signed CSCA master-list pipeline; extend it for Active
  Authentication (Phase 1) behind its existing `useExtendedMode` affordances.
- Conformance vector runner wired into CI from day one; device benchmark
  corpus before any claim ships.

## Spec baseline mode (review finding 1)

The 15 capabilities under `openspec/specs/` are the **accepted baseline
contract** (v2.6, revised through fifteen external review rounds — see
[`../../REVIEW-INTEGRATION.md`](../../REVIEW-INTEGRATION.md)). This change
intentionally carries **no capability deltas**: it is the implementation
driver against the baseline, and its archive operation records acceptance of
the implementation, not spec text. Future protocol modifications MUST arrive
as new changes with `ADDED / MODIFIED / REMOVED Requirements` deltas and are
then folded into `specs/`. The zero-delta choice is now machine-readable:
[`.openspec.yaml`](.openspec.yaml) sets `skip_specs: true` per the
[OpenSpec change-metadata contract](https://openspec.dev/docs/configuration/change-metadata)
(reviewed 2026-11-26; the CLI 2.2.0 validator's real rule is
`hasAnyFileUnder(specsDir)`: with `skip_specs: true`, the DELTA check is
skipped when recursion finds no qualifying non-dot FILE or symlink —
dot-prefixed names are skipped along with whole dot-directories and their
contents, an empty visible subdirectory counts as nothing, while a visible
dangling symlink DOES count, `specs/.gitkeep` passes, and a visible
`specs/notes.txt` raises `CHANGE_SKIP_SPECS_CONFLICT` (never parsed as a
delta — its presence alone conflicts) — while the validator's other checks
(tasks, structure) continue to run either way. This change ships with no
visible files under `specs/`. OpenSpec-CLI strict validation (`openspec validate
--all --strict`) and a disposable-checkout `archive` run are explicit
acceptance steps of task 1.6, pinned to the exact CLI version recorded in the
release record (`pnpm lint:docs` covers diagrams and links meanwhile).

## Capabilities (baseline, referenced — not added by this change)

| Capability | Role in this change |
|---|---|
| app-architecture, key-management, personhood-commitment, did-bsv, passport-reading, enrollment-registry, credentials, presentation-brc103, presentation-oid4vp, zk-presentations, consent-and-privacy, conformance-and-benchmarks | Implemented by tasks M1–M4, M6 |
| device-management, recovery-and-migration | Implemented by task M5 (lifecycle), gated in M6 |
| cdd-custody | Phase-2 profile; own acceptance decision, excluded from Phase-1 enablement |

## Impact

- New runtime deps: expo-nfc-passport-reader (local path/dev build, pinned
  `14e4966`), camera OCR module, deep-linking, crypto JSI module (blst-based),
  SNARK prover runtime; `did:bsv` resolver via any method-§7-conformant
  endpoint (mode-scoped substitution: resolver-trusted needs a pinned
response-signature key; full-client needs the named evidence endpoints —
"§7 base URL alone" is not substitutable in full-client mode).
- Native entitlements: iOS NFC tag-reading capability + `NFCReaderUsageDescription`
  (config plugin), Android NFC permission (library manifest).
- External services needed to exercise flows: registry endpoint, TS resolver /
  overlay driver, test issuer, CDD custodian (mock acceptable for E2E).
- No changes to the whitepaper; specs restate its numbers with provenance tags.
