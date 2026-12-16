# Tasks: add-pq-hybrid-key-agreement

Same conventions as `build-rn-identity-wallet/tasks.md`: every task carries
**phase**, producing party, and the exit condition where it differs from the
task text. Tasks marked *extends* add to the named `build-rn-identity-wallet`
task and close with it.

## 1 — Keys and transport

- [ ] 1.1 **P0/wallet** TLS hybrid group: HTTPS to BRC-104, registry,
      custodian, escrow and issuer endpoints negotiates `X25519MLKEM768`
      (RFC 10024) where both ends implement the profile, SHOULD elsewhere;
      recorded-handshake check per endpoint; touches 3.8 (registry client);
      platform TLS floor open (`app-architecture`, §8.12)
- [ ] 1.2 **P0/wallet** Per-relationship ML-KEM-768 key pairs from
      `z_device` + `scope_RP` under their own domain, never the root's or
      another context's; device-local decapsulation keys in secure storage,
      fresh keys and a re-send request after restore — **blocked on the G.7
      derivation pin**, research flag only until vectors exist
      (`key-management`)
- [ ] 1.3 **P0/wallet** Root DID Document builder refuses any `keyAgreement`
      entry (`did-bsv`)
- [ ] 1.4 **P0/wallet** Issuer/service ML-KEM `keyAgreement` entries under an
      unpinned method type are not used for hybrid encryption; the capability
      declaration says so once (`did-bsv`)

## 2 — Encryption paths

- [ ] 2.1 **P0/wallet** Declared classical transition: capability
      declaration and Settings list each shipped §8.12 path as hybrid,
      classical-transitional (keyrings, BRC-103 payloads without TLS,
      pairing and proving-device channels, share delivery), classical by
      baseline (OID4VP response encryption, mdoc sessions), classical by
      destination (exports) or symmetric (backup, at-rest wrapping); export
      sheet declares a classical export; no post-quantum claim for a
      classical path; touches 4.3, 4.12 and 5.1 (`app-architecture`,
      `credentials`, `presentation-oid4vp`, `consent-and-privacy`)
- [ ] 2.2 **P0+/wallet+protocol-corpus** Hybrid key agreement (§8.12) for
      BRC-2/keyrings (one ML-KEM encapsulation per message or per keyring),
      BRC-103 payloads without TLS, pairing and proving-device channels
      (ML-KEM keys per pairing, authenticated with the pairing's ECDH keys)
      and exports to hybrid destinations: suite label in KDF and AEAD
      associated data, both keys authenticated by one signature, no
      classical fallback to a party with a hybrid key published under the
      pinned suite, hybrid vector family + negatives — **blocked on the
      combiner and per-relationship derivation pins** (keyrings and BRC-103
      payloads, the BRC-2 row, also on the BRC-2 extension BRC); until then
      2.1 governs (`key-management`, `credentials`, `presentation-brc103`,
      `device-management`, `consent-and-privacy`,
      `conformance-and-benchmarks`)
- [ ] 2.3 **P0/wallet** *Extends 4.1:* personal data on WS without TLS
      payload-encrypted under BRC-2 (classical, declared per 2.1, until
      2.2; BRC-2 parameters and envelope open until pinned); handshake
      metadata (`Q_RP`, nonces) declared as cleartext; keyrings received
      under the per-relationship context, never root DID keys
      (`presentation-brc103`, §8.12)

## 3 — Lifecycle and gates

- [ ] 3.1 **P0/wallet** *Extends 5.2:* backup under a 256-bit AEAD key,
      memory-hard KDF + stated strength for passphrase keys, share delivery
      over a channel encrypted per the §8.12 provisioning row; `s` transport
      under §8.12 (`recovery-and-migration`, `personhood-commitment`, §8.12)
- [ ] 3.2 **P2/wallet+services** *Extends 5.5:* company and custodian
      secp256k1 + ML-KEM-768 key pairs authenticated as a pair (company pair
      checked before approval #1, custodian pair before signing), hybrid
      share and resolution wrapping, substituted-ML-KEM and classical-wrap
      negatives (`cdd-custody`) — **not enabled before the combiner and
      per-relationship derivation pins** (§8.12, no classical transition)
- [ ] 3.3 **P2/QA Gate** *Extends 6.5:* the P2 CDD provisioning E2E runs
      only after the combiner and per-relationship derivation pins
      (`conformance-and-benchmarks`)
