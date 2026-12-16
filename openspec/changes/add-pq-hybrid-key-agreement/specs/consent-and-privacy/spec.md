## ADDED Requirements

### Requirement: Export encryption follows the destination

A data export to a destination the holder chooses SHALL use hybrid key
agreement when the destination has published a hybrid key under the pinned
suite. Otherwise, including every export before the combiner and the
per-relationship derivation are pinned, it MAY be classical, and the wallet
MUST declare that to the holder before the export runs (Spec §8.12, §15.7).

#### Scenario: Classical export declared

- **WHEN** the holder exports to a destination without a pinned-suite hybrid
  key, or to any destination before the pins
- **THEN** the export sheet states that the encryption is classical and not
  post-quantum before the holder confirms, and an export to a destination
  with a pinned-suite hybrid key after the pins uses hybrid key agreement.
