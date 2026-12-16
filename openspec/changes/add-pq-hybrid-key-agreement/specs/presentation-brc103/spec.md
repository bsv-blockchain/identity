## ADDED Requirements

### Requirement: Payload encryption on transports without TLS

Over NFC, WebSocket or other transports without TLS, personal data SHALL be
payload-encrypted under the BRC-2 row of §8.12, since the transport adds no
confidentiality. Holders receive keyrings under per-relationship keys, never
under the root DID's `keyAgreement` (Spec §8.12, §14.4). The BRC-2 parameters
and envelope for these payloads are open until pinned with vectors.

#### Scenario: Plain WebSocket capture shows only ciphertext

- **WHEN** a presentation carrying personal data runs over a WebSocket without
  TLS and the full capture is inspected
- **THEN** every personal-data field appears only as BRC-2 ciphertext with
  the RP as recipient, while the handshake's authentication metadata
  (`identityKey` = `Q_RP`, nonces, signatures) stays in clear, and the
  capability declaration says so and names the payload encryption classical
  and not post-quantum until the combiner, the per-relationship derivation
  and the BRC-2 extension are pinned.

#### Scenario: Keyring addressed to the relationship context

- **WHEN** an issuer delivers a BRC-52 keyring to the holder
- **THEN** it is encrypted to the holder's per-relationship keys for that
  issuer's scope, and no key from the root DID Document is used.
