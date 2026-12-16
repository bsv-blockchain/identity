## ADDED Requirements

### Requirement: OPEN — Hybrid keyring encryption

BRC-2 field encryption and BRC-52/53 keyrings SHALL use hybrid key agreement
(§8.12) once the combiner, the per-relationship derivation and the BRC-2
hybrid extension, a new BRC (G.7), are pinned: BRC-2 keeps its static-static ECDH leg, with a fresh ML-KEM
encapsulation per message or one per keyring. Until then they MAY stay
classical, `brc52-keyring` remains available, and the capability declaration
MUST mark them not post-quantum (Spec §8.12, C.2).

#### Scenario: Keyring before and after the pin

- **WHEN** the wallet builds a BRC-52 revelation keyring for a verifier,
  before and after the combiner, the per-relationship derivation and the
  BRC-2 extension are pinned
- **THEN** before the pins the keyring is classical and declared not
  post-quantum; after them, a verifier with a hybrid key published under the
  pinned suite receives a keyring carrying ML-KEM encapsulations (one per
  keyring or one per message), never a classical-only one.
