## ADDED Requirements

### Requirement: Backup and share-delivery encryption

The backup SHALL be encrypted under a symmetric AEAD with a 256-bit key. A
key derived from a passphrase is only as strong as the passphrase, so it MUST
come from a memory-hard KDF and the backup MUST state its strength. M-of-N
shares need no encryption to exist, but sending one to its holder MUST use a
channel encrypted as the §8.12 provisioning row requires; the provisioning
content and approval rules do not apply to shares (Spec §8.6, §8.12).

#### Scenario: Passphrase-protected backup states its strength

- **WHEN** the holder protects an offline backup with a passphrase
- **THEN** the 256-bit AEAD key comes from a memory-hard KDF whose parameters
  are recorded with the backup, and the setup screen states that the backup
  is only as strong as the passphrase.

#### Scenario: Share delivered over a provisioning-row channel

- **WHEN** the wallet sends an M-of-N share to its holder, a device or a
  third-party service
- **THEN** the transfer uses hybrid key agreement with fresh ML-KEM keys, or,
  before the combiner and the per-relationship derivation are pinned, a
  classical channel declared not post-quantum, and no device pairing step is
  required of the share holder.
