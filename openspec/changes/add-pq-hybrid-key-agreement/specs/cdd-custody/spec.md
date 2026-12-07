## ADDED Requirements

### Requirement: Recipient key pairs authenticated as a pair

The company's, the custodian's and the escrow's encryption keys SHALL each be
a secp256k1 and ML-KEM-768 key pair, authenticated as a pair. The grant names
both keys of each pair it carries, the provisioning receipt binds the fingerprints of both keys of the
company's pair, and the company verifies both fingerprints (Spec C.6, §8.12).

#### Scenario: Receipt with one fingerprint refused

- **WHEN** a provisioning receipt binds only the secp256k1 fingerprint of the
  company's pair
- **THEN** the company refuses onboarding on the recipient-key binding.

### Requirement: Wallet checks recipient key pairs

The wallet MUST check that one signature authenticates both company keys on
receipt, before it shows approval #1 or sends the custodian proof, and MUST
check the custodian's pair the same way before it signs the grant (Spec C.6,
§8.12).

#### Scenario: Unpaired company key refused before consent

- **WHEN** a company offers a secp256k1 encryption key whose ML-KEM-768 key
  is missing or not covered by the same signature
- **THEN** the wallet shows no approval sheet, sends no custodian proof,
  freezes no grant body, and records the failed key-pair binding.

### Requirement: OPEN — CDD profile gated on the hybrid pins

Each 2-of-3 share SHALL be wrapped to its holder (custodian, company or
escrow), and the resolution ciphertext to the custodian, under hybrid key
agreement (§8.12). The combiner and the per-relationship derivation are open
(G.7) and the classical transition does not apply to CDD: the wallet MUST NOT
enable this profile until both are pinned with vectors. Share holders keep
their decapsulation keys for the §10.10 retention period (Spec §8.12, §10.10,
C.6, §23).

#### Scenario: CDD absent before the pins

- **WHEN** a build ships before the combiner and the per-relationship
  derivation are pinned
- **THEN** its capability declaration omits the CDD profile and the onboarding
  entry point is unavailable, whatever other Phase-2 gates have passed.

#### Scenario: Substituted ML-KEM key or ciphertext rejected

- **WHEN** (a) the ML-KEM key of the company key pair is replaced on its way
  to the wallet while the secp256k1 key is unchanged, or (b) the ML-KEM
  ciphertext of the company-wrapped share is replaced on the
  custodian-to-wallet leg, before the wallet signs the grant
- **THEN** the wallet refuses (a) at its key-pair check, and the company
  refuses (b) as `share-unusable`, because its share no longer decrypts
  under the derived key; a substitution after the wallet signs fails
  earlier, at digest equality or as `grant-signature-invalid`.

#### Scenario: Classical-only wrap refused

- **WHEN** the company-wrapped share arrives wrapped with ECDH alone, under a
  classical suite label
- **THEN** the company refuses it as `share-unusable` and onboarding does not
  complete, since the profile has no classical transition.
