## ADDED Requirements

### Requirement: Hybrid key agreement vectors and negatives

The runner SHALL carry the §21.2 hybrid key agreement family: combiner
vectors, per-relationship ML-KEM key derivation, and negatives for
classical-only encryption to a party with a hybrid key published under the
pinned suite, substituted ML-KEM keys and mismatched suite labels, plus the
CDD substitution negatives. Until the combiner and the derivation are pinned
the family is `missing (external corpus pending)` and the P2 CDD suite does
not run (Spec §8.12, §21.2).

#### Scenario: Hybrid negatives travel in the corpus

- **WHEN** the pinned corpus carries the hybrid family and the runner asks
  the wallet to encrypt to a recipient with a pinned-suite hybrid key, offers
  it a counterparty key pair with a substituted ML-KEM key, and feeds it a
  ciphertext with a mismatched suite label
- **THEN** the wallet produces no classical-only ciphertext, does not use the
  substituted key, and fails AEAD verification on the mismatched label; a
  build run before the pins tallies the family `missing`, never `pass`.
