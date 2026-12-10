## ADDED Requirements

### Requirement: Hybrid TLS to profile endpoints

HTTPS connections to BRC-104, registry, custodian, escrow and issuer
endpoints SHALL negotiate the hybrid group `X25519MLKEM768` (RFC 10024) where
both ends implement this profile, and SHOULD elsewhere (Spec §8.12). Which
platform TLS stacks offer the group, and what a build does where none does,
are open.

#### Scenario: Profile endpoint handshake

- **WHEN** the conformance run connects to each profile endpoint that
  implements this profile
- **THEN** every recorded TLS handshake negotiated `X25519MLKEM768`, and a
  handshake that settled on a classical-only group fails the run.

### Requirement: Encryption paths declared per §8.12

The capability declaration SHALL list every §8.12 path the build ships as
hybrid (TLS where `X25519MLKEM768` is negotiated), classical-transitional
(until the combiner and derivation pins, plus the BRC-2 extension for
keyrings and BRC-103 payloads, the BRC-2 row), classical by baseline (OID4VP,
mdoc), classical by destination (exports) or symmetric (backup, at-rest wrapping), and MUST NOT call a
classical path post-quantum (Spec §8.12, §20.8).

#### Scenario: Settings shows the transition honestly

- **WHEN** a build without the combiner and derivation pins opens the
  Settings capability screen
- **THEN** keyrings, BRC-103 payload encryption, the pairing and
  proving-device channels and share delivery are listed as
  classical-transitional, OID4VP and mdoc as classical by baseline, exports
  per destination, backup and at-rest wrapping as symmetric, hybrid TLS as
  hybrid, CDD is absent, and no screen or share text calls a classical path
  post-quantum.
