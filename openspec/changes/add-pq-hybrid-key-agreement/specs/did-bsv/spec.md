## ADDED Requirements

### Requirement: Root DID publishes no keyAgreement

The holder's root DID Document SHALL publish no `keyAgreement` entry: B.2
permits `keyAgreement` only in an issuer's or service's document, a root DID
never serves as a recipient for relationship data, and holders receive
keyrings under per-relationship keys (Spec B.2, §8.12). Refusing every entry,
not only relationship-data use, is this pack's reading; it is open until the
whitepaper confirms it.

#### Scenario: Root document carries no keyAgreement

- **WHEN** the wallet builds any root DID Document version
- **THEN** it contains no `keyAgreement` entry, and a builder input adding one
  is refused.

### Requirement: OPEN — ML-KEM-768 keyAgreement method type

`keyAgreement` MAY be present for keyring key-wrap in an issuer's or
service's DID Document; under §8.12 it lists a secp256k1 key and an
ML-KEM-768 encapsulation key. The ML-KEM verification-method type is open
(G.7), and method v1.0 RC §4 admits only secp256k1 `JsonWebKey2020` methods.
Until the type is pinned the wallet MUST NOT use such a key for hybrid
encryption; whether the rest of that document stays usable is open (Spec B.2,
§8.12).

#### Scenario: Issuer ML-KEM entry before the type is pinned

- **WHEN** the wallet resolves an issuer DID whose `keyAgreement` lists an
  ML-KEM-768 key under an unpinned method type
- **THEN** it does not use that key for hybrid encryption, encrypts to that
  issuer only under the classical transition, and its capability declaration
  states once that unpinned ML-KEM `keyAgreement` entries are not used.
