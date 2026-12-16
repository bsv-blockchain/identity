# Change: add-pq-hybrid-key-agreement

## Why

Whitepaper commit 7fcf27e added §8.12 "Key agreement and encryption": the
encryption paths it marks Hybrid derive their keys from hybrid key agreement (the path's ECDH
plus ML-KEM-768), with combiner, key-scope, authentication, downgrade,
retention and transition rules, and a table of paths. Later §8.12 edits limit
the downgrade rule to keys published under the pinned suite, limit retention
to parties that archive data (a holder's per-relationship keys are
device-local), add a row for data export, and make the transition, the §23
gate and CDD wait for both the combiner and the per-relationship derivation.
The same commit rewrote the §20.8 post-quantum limits, added the §23
post-quantum track and new G.7 open items. The v2.6 baseline in `specs/`
predates all of this.

## What Changes

- Per-relationship ML-KEM-768 key pairs from `z_device` and `scope_RP`
  (derivation OPEN, G.7), the combiner inputs (combiner OPEN, G.7),
  authentication as a pair, downgrade protection, device-local holder keys.
- Hybrid channels for device provisioning (ML-KEM keys authenticated with the
  pairing's ECDH keys), designated proving devices, share delivery and BRC-103 payloads on transports without TLS; a symmetric 256-bit
  AEAD backup with a memory-hard KDF for passphrase keys.
- BRC-2 and BRC-52/53 keyrings hybrid once the combiner, the per-relationship
  derivation and the BRC-2 extension (a new BRC) are pinned, and BRC-103
  payloads on transports without TLS likewise (the BRC-2 row); classical and
  declared not post-quantum until then.
- CDD company and custodian encryption keys become secp256k1 + ML-KEM-768
  pairs; shares and the resolution ciphertext are wrapped under hybrid key
  agreement; the CDD profile is not enabled before the combiner and the
  per-relationship derivation are pinned.
- OID4VP response encryption and mdoc sessions stay classical as a declared
  residual limit.
- The holder's root DID publishes no `keyAgreement`; ML-KEM `keyAgreement` entries on issuer and service DIDs wait for a method
  type (OPEN, G.7).
- TLS hybrid group `X25519MLKEM768` (RFC 10024) to profile endpoints,
  per-path capability declarations, export encryption per destination,
  `s` transport under §8.12, and the §21.2 hybrid vector family.

## Capabilities

| Capability | Delta |
|---|---|
| key-management | ADDED 4 requirements, MODIFIED "Secure storage and unlock" |
| device-management | ADDED 1, MODIFIED "Provisioning channel contents", "Designated proving device mode" |
| recovery-and-migration | ADDED 1 |
| personhood-commitment | ADDED 1 |
| cdd-custody | ADDED 3 |
| credentials | ADDED 1 |
| presentation-brc103 | ADDED 1 |
| presentation-oid4vp | ADDED 1 |
| did-bsv | ADDED 2 |
| consent-and-privacy | ADDED 1 |
| app-architecture | ADDED 2 |
| conformance-and-benchmarks | ADDED 1 |

## Non-requirement edits on archive

Deltas cannot carry these; apply them by hand when the change is archived.

- `key-management` key-hierarchy diagram: add a node `KEM["ML-KEM-768 key pair per relationship context (§8.12)<br/>from z_device + scope_RP under its own domain<br/>derivation OPEN (G.7)"]` and the edge `Z -- "per-RP, own domain" --> KEM`.
- `device-management` provisioning diagram: the first message becomes `Ctl->>New: authenticated channel encrypted under §8.12, ML-KEM keys per pairing (holder approves pairing)`.
- `cdd-custody` onboarding diagram: the company sends its encryption key pair (secp256k1 + ML-KEM-768, §8.12); a new wallet step checks that one signature authenticates both company keys; the resolution payload is sealed to the custodian and the company share wrapped to the company key pair under hybrid key agreement; the receipt binds the fingerprints of both recipient keys and the company verifies the binding of both.
- `did-bsv`: a new informative section "Post-quantum control" before `## Requirements`, stating that the `did:bsv` control keys are public in every chain output except revocation and exposed to a party able to compute discrete logarithms (Spec §20.8), and that hash-based control locks are an external method change, drafted in [`docs/proposals/did-bsv-pq-control.md`](../../../docs/proposals/did-bsv-pq-control.md), not part of this pack.
- `README.md`: the `s` row of "The three values" says pairing and backup encrypt "per §8.12"; drop every reference to this change: the attributions in the Phase 2 and post-quantum track bullets, the paragraph after the Open-items table that says the last five rows come from it, and, in the paragraph that begins "The rows from the change gate only the claims", the words "the change" (replace them with "the §8.12 and post-quantum rows").

The baseline bodies of "Presentation secret s", "Grant content and signing" and "Final provisioning evidence reaches the company intact" keep their singular wording after archive; the ADDED requirements above state the §8.12 rules for those touchpoints.

## Impact

- New cryptographic dependency: ML-KEM-768 (FIPS 203) in the crypto module.
  No path §8.12 marks Hybrid may claim conformance before the combiner and
  the per-relationship derivation (and, for keyrings and BRC-103 payloads,
  the BRC-2 row, the BRC-2 extension)
  are pinned with vectors (G.7); until then those paths ship classical and
  declared not post-quantum. Hybrid TLS and the symmetric paths do not wait.
- Platform TLS stacks must offer `X25519MLKEM768` to profile endpoints; the
  OS floor and the fallback where none does are open.
- CDD (Phase 2) is blocked on the combiner and derivation pins.
- Implementation tasks are in [`tasks.md`](tasks.md); they extend tasks 4.1,
  5.2, 5.5 and 6.5 of `build-rn-identity-wallet` and touch 3.8, 4.3, 4.12
  and 5.1.
