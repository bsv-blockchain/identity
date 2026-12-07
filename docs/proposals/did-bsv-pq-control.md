# did:bsv: post-quantum control locks

Status: draft for discussion with the `did:bsv` method owner, December 2026. It is not part of the identity profile, which references it from [whitepaper §20.8](../../whitepaper.md) and G.7. Nothing here is implemented, measured or reviewed.

## Problem

Every `did:bsv` chain output except revocation locks with `OP_m <subjectKey> <controllerKey> OP_2 OP_CHECKMULTISIG`, followed by the method's `OP_RETURN` payload (method §3). Both keys are compressed secp256k1 points written into the locking script, so they are public from the moment the output exists. A party able to compute discrete logarithms recovers both private keys. It can then publish a new DID Document (the 2-of-2 update) or deactivate the DID (1-of-2).

Rotating to another secp256k1 key moves the exposure to the new key without removing it.

## Interim option: hashed keys

Without new cryptography, outputs could commit to key hashes instead of keys, with the keys revealed only by the spend, and every update rotating to fresh keys. That shortens a key's exposure from the DID's lifetime to the time a spend sits unconfirmed. It does not help against an attacker fast enough to work inside that window, and it is still a method change, since resolvers expect the multisig prefix.

## Proposal

**Output templates.** A new method version replaces the multisig prefix with one hash-based lock per party. The kind indicators and payload pushes stay as they are; only the lock changes.

- **One-time locks (WOTS+).** Each output commits to the hash of each party's next WOTS+ public key. A spend reveals the signature and the public seed; the script recomputes the public key from the signature and checks it against the committed hash. The new output commits to fresh key hashes. With the RFC 8391 parameters `n = 32`, `w = 16`, a WOTS+ signature is 67 chain values, 2,144 bytes.
- **Reusable anchors (SLH-DSA).** For keys that must sign more than once without tracking state, such as a recovery or long-lived controller key, use SLH-DSA (FIPS 205). SLH-DSA-SHA2-128s has a 32-byte public key and a 7,856-byte signature. Every output also carries one SLH-DSA fallback key per party. Each party's fallback can replace only that party's own WOTS+ leg, so the 1-of-2 and 2-of-2 rules still hold and a one-time key that can no longer be used safely does not lose the DID.
- **Kinds.** 1-of-2 (document output: either party), 2-of-2 (issuance, funding, update) and revocation keep their current meaning.

**Signing independent of funding.** The method currently signs with `SIGHASH_ALL | SIGHASH_FORKID`, which commits to every input, fee inputs included. If a fee input were double-spent after broadcast, the only transaction the one-time key may sign could never be mined, and the holder would have to reuse the key or lose the DID. The new locks therefore require `SIGHASH_ALL | SIGHASH_ANYONECANPAY | SIGHASH_FORKID`. The signed preimage covers the DID input and every output, but no other input, so the same signature stays valid with a different fee input.

`SIGHASH_SINGLE` is not an option. Its preimage does not include the input's index, so anyone could move the signed DID input and its output to index 1 and put an output of their own at index 0, which is where `did:bsv` reads the successor from. With every output fixed, output 0 is always the signed one.

The cost is that a transaction can have no change output beyond those signed. Fees come either from the DID chain's own value (the input carries more than the fixed outputs) or from a fee input of exact value prepared in advance. An underpaid transaction cannot be bumped without a new signature, which for a one-time key means the SLH-DSA fallback.

**Binding a signature to the transaction.** Script has no opcode for hash-based signatures. The lock therefore verifies the WOTS+ or SLH-DSA signature over a sighash preimage that the unlocking script pushes, using `OP_SHA256`. It then checks that this preimage is the spending transaction's real preimage with the OP_PUSH_TX technique: the script computes an ECDSA signature from the pushed preimage's hash with a fixed, public key and nonce, appends the sighash flag itself, normalizes the signature to low-S, and verifies it with `OP_CHECKSIG` against the transaction.

Because the key is public, the check adds no secret a quantum attacker could recover. The computed signature verifies for the true sighash and for exactly one other value derived from it; reaching either from a different preimage needs a SHA-256 preimage attack. This argument needs an independent review before adoption.

**Resolution.** Resolvers (method §9) must accept the new templates. A DID's chain may switch to them once, during migration, and never switch back.

## Rules

- **A one-time key signs exactly one preimage.** A second WOTS+ signature under the same key lets anyone forge. With funding-independent signing, replacing a double-spent fee input needs no new signature. Changing the fee does, so a one-time key that must be abandoned is replaced through that party's SLH-DSA fallback.
- **Both parties commit to their next keys.** Every output that has a successor commits to both parties' next key hashes, so both wallets supply a next key before any spend that creates a new output. A 1-of-2 deactivation creates no successor and needs nothing.
- **Next keys come from a seed** (an XMSS-style PRF), so a backup stays one secret per party.
- **Funding inputs and fees stay ECDSA.** A quantum attacker could take a fee output, but with funding-independent signing the holder attaches another fee input of the same value, and the DID outputs stay as signed.

## Migration

A DID created today moves to the new locks with one 2-of-2 update signed under its current ECDSA keys; the update's new output carries the hash locks. Until a DID has migrated, a quantum attacker can perform that same update first, so migration has to finish before such an attacker exists. Signatures already in a DID's history stay readable as history, but they prove nothing against a quantum attacker after the fact; block order is approximate evidence only (whitepaper §7.6).

## Costs and open measurements

- **Verification work.** WOTS+ verification is up to 990 chain steps (the checksum caps it below 67 × 15), and each RFC 8391 chain step costs three SHA-256 calls. SLH-DSA verification needs thousands of hash calls.
- **Size and fees.** The pushed preimage contains the whole locking script as its scriptCode, which roughly doubles the size of a spend. The SLH-DSA fallback verifier sits in every locking script, and so in every scriptCode. The byte size of locking and unlocking scripts and the resulting fees have not been measured.
- **Miner policy.** Acceptance of large non-standard scripts by miners and by the overlay/Teranode resolution path.
- **Resolver changes.** Template parsing and SPV current-state proofs (whitepaper B.5).
- **Parameters.** WOTS+ and SLH-DSA instances built on SHA2-256, which Script has natively (`OP_SHA256`).
- **Review.** The OP_PUSH_TX binding argument, the sighash-mode change (including splicing under every mode considered), and one-time-key handling in wallets.

## Out of scope

- BRC-103 relationship keys and other secp256k1 uses, which are as exposed as the DID keys but carry less impact.
- Funding outputs and fees.
- The credential layer. Its successor suite is a research track in whitepaper G.8.
