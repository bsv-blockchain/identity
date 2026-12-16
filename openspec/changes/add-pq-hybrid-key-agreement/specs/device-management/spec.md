## ADDED Requirements

### Requirement: Pairing key authentication

Each pairing's ML-KEM keys SHALL be authenticated together with that
pairing's ECDH keys, by whatever authenticates those ECDH keys in the
pairing, and never separately (Spec §8.12). How the ML-KEM keys enter the
pairing's authentication is open and is pinned with the combiner (G.7).

#### Scenario: Unbound pairing key refused

- **WHEN** a pairing offers an ML-KEM key that the pairing's authentication
  of its ECDH keys does not cover
- **THEN** once the combiner and the per-relationship derivation are pinned,
  the pairing aborts before any `s` or witness is sent and the failed
  binding is recorded; before then the ML-KEM key is not used and the
  pairing runs under the classical transition, declared not post-quantum.

## MODIFIED Requirements

### Requirement: Provisioning channel contents

Device provisioning SHALL transfer only `s` and the necessary credential
witnesses over an authenticated channel, encrypted under §8.12 and explicitly
approved in the holder's control context, and MUST NOT distribute the
recovery root or any DID control private key. The channel uses hybrid key
agreement with ML-KEM keys generated per pairing; until the combiner and the
per-relationship derivation are pinned it MAY be classical and MUST be
declared not post-quantum (Spec §8.9, §8.12).

#### Scenario: New phone setup

- **WHEN** the holder pairs a second phone by QR + session passphrase
- **THEN** the new device ends with `s`, witnesses, its own `z_device`,
  secp256k1 key, and `d`/`D`, and its keychain holds no root or control key.

#### Scenario: Pairing channel key agreement

- **WHEN** two pairings run, before and after the combiner and the
  per-relationship derivation are pinned
- **THEN** before the pin the capability declaration names the pairing
  channel classical and not post-quantum; after it, each pairing generates
  fresh ML-KEM keys that no other pairing reuses.

### Requirement: Designated proving device mode

The deployment MAY support a mode where client devices request presentations
from a designated proving device that never shares `s` with clients; the proving
device MUST check each requesting client's current authorization, the
client-to-proving-device channel follows the provisioning channel's §8.12
rule, and the transfer boundaries shown to the holder MUST match the declared
custody profile (Spec §8.9, §8.11, §8.12).

#### Scenario: Watch presents via phone

- **WHEN** a client device requests a presentation from the proving phone
- **THEN** the proving phone verifies the client's authorization state, builds
  the proof itself, and only the proof + `pid` travel back.
