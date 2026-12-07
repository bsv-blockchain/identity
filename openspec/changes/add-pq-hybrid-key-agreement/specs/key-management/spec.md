## ADDED Requirements

### Requirement: OPEN — Per-relationship ML-KEM-768 key pairs

Each relationship context SHALL use its own ML-KEM-768 (FIPS 203) key pair,
derived from `z_device` and `scope_RP` under its own domain, and MUST NOT use
the root DID's key or another context's: a reused encapsulation key would
correlate relationships. The derivation is open (G.7): until it and the
combiner are pinned with vectors, no path §8.12 marks Hybrid claims hybrid
key agreement, and those paths run under the §8.12 transition (Spec §8.12,
§8.2).

#### Scenario: Distinct scopes, distinct encapsulation keys

- **WHEN** two relationship contexts at distinct scopes on the same device
  each derive an ML-KEM-768 key pair
- **THEN** the encapsulation keys differ, neither appears in the root DID
  Document, and pooled transcripts of both RPs expose no common ML-KEM key.

#### Scenario: Unpinned derivation ships the declared transition

- **WHEN** a build ships before the derivation and the combiner are pinned
- **THEN** relationship encryption paths run classical, the capability
  declaration marks them not post-quantum, and ML-KEM keys from an unpinned
  derivation exist only behind a research flag, never as a conformant
  surface.

### Requirement: OPEN — Hybrid combiner inputs

The derived key SHALL bind both shared secrets, the sender's ECDH public key,
the recipient's ECDH public key, the recipient's ML-KEM encapsulation key, the
ML-KEM ciphertext, and a label naming the suite and the path. The combiner
and its encoding are open (G.7) and MUST be pinned with vectors, together
with the per-relationship derivation, before a path claims hybrid key
agreement. Content keys for hybrid and symmetric paths are
256-bit AEAD keys (Spec §8.12).

#### Scenario: Each combiner input changes the key

- **WHEN** the pinned combiner vectors vary each bound input in turn, the
  ML-KEM ciphertext included
- **THEN** every variation yields a different derived key, and the AEAD
  content key is 256 bits.

### Requirement: Hybrid key authentication and retention

An ML-KEM encapsulation key SHALL be authenticated by the same signature that
authenticates its ECDH partner key, and every artefact that names a recipient
key MUST name both keys. The holder's per-relationship keys are device-local,
like `Q_RP`: data encrypted to them is delivered, not archived, and a restored
wallet derives fresh keys and asks for anything it still needs to be sent
again (Spec §8.12, §8.2).

#### Scenario: Unauthenticated ML-KEM key refused

- **WHEN** the wallet receives a counterparty's ECDH key together with an
  ML-KEM encapsulation key that the signature over the ECDH key does not
  cover
- **THEN** the wallet does not use that ML-KEM key and records the failed
  binding: once the combiner and the per-relationship derivation are pinned
  it encrypts nothing to that pair, and before then the path continues under
  the classical transition.

#### Scenario: Restored wallet asks for re-sending

- **WHEN** a wallet is restored on a new device and a credential keyring
  encrypted to an old per-relationship key is still needed
- **THEN** the wallet derives fresh per-relationship keys from the new
  `z_device`, never restores the old decapsulation keys from backup, and asks
  the sender to send the keyring again.

### Requirement: Hybrid downgrade protection

On every hybrid path the suite label SHALL enter the key derivation and the
AEAD's associated data. Once a party has published a hybrid key for a path
under the pinned suite, the wallet MUST NOT fall back to classical-only
encryption to that party. A key published before the suite is pinned carries
no such commitment and is not used for hybrid encryption (Spec §8.12).

#### Scenario: Downgrade to a hybrid recipient refused

- **WHEN** the wallet encrypts to a recipient that has published a hybrid
  key for the path under the pinned suite, and separately receives a
  ciphertext whose suite label differs from the one bound in its derivation
- **THEN** it produces no classical-only ciphertext for that recipient, and
  the mismatched-label ciphertext fails AEAD verification. An ML-KEM key the
  recipient published before the pin is not used for hybrid encryption.

## MODIFIED Requirements

### Requirement: Secure storage and unlock

Private material (`r_root`, control keys, `s`, `z_device`, `d`, `k_RP`,
ML-KEM decapsulation keys) SHALL be
encrypted at rest using OS/hardware protection (`kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`
on iOS; hardware-backed Keystore master key on Android), unwrapped only after
local user verification (device biometric or strong PIN), and wiped from
application memory after use batches complete where the platform allows.
At-rest wrapping uses symmetric 256-bit keys (Spec §8.12).

#### Scenario: Locked storage

- **WHEN** the OS keystore is unavailable (passcode removed / keystore reset)
- **THEN** the app enters `E_STORAGE_LOCKED`, performs no signature or proof,
  and directs the holder to recovery (spec 13).

#### Scenario: Malware-era honesty

- **WHEN** the Settings custody screen is opened
- **THEN** it states that secrets materialize in app memory during authorized
  use and that malware active during use can extract them (Spec §8.11), with no
  "hardware-isolated keys" claim.
