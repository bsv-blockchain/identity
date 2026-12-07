# Identity Wallet — OpenSpec Index

Holder-side mobile wallet (React Native + TypeScript) for the BSV Unified
Identity proposal. These specs are the **accepted baseline contract** (v2.6,
revised through fifteen external review rounds — see
[REVIEW-INTEGRATION.md](REVIEW-INTEGRATION.md)) and
are self-contained wherever a construction is closed: constants, formats, and
state machines are restated with `Spec §…` provenance back to
[`../whitepaper.md`](../whitepaper.md) (normative) and
[`../technical-whitepaper.md`](../technical-whitepaper.md) (explanatory). Where
the whitepaper itself leaves a construction **Open** (G.7), this pack defers it
deliberately — the Open-items table below says who owns each and what evidence
closes it, so a research dependency is never mistaken for an omission.

## Capabilities

| # | Spec | Covers | Spec refs |
|---|------|--------|-----------|
| 1 | [app-architecture](specs/app-architecture/spec.md) | Module map, phase flags, native bridges, error taxonomy, telemetry scrubbing | §6, §21, §23 |
| 2 | [key-management](specs/key-management/spec.md) | Root secret, BRC-42/43, `z_device`→`Q_RP` contexts, device `d`/`D`, custody profiles | §8, B.2 |
| 3 | [personhood-commitment](specs/personhood-commitment/spec.md) | `s`, `n`, uniqueness tag, `pid`, hash/DST registry, scalar rules | §8.4, C.4, G.1–G.3 |
| 4 | [did-bsv](specs/did-bsv/spec.md) | `did:bsv` method v1.0 RC: tx kinds, signing rules, §6 resolution, §7 HTTP contract, profile deviation for BLS device keys | §7, App. B, [method spec](https://did-bsv.bsvb.net/spec/did-bsv/) |
| 5 | [passport-reading](specs/passport-reading/spec.md) | MRZ OCR, `expo-nfc-passport-reader` integration (BAC baseline, PA verdicts, SOD evidence, master lists; remote AA + mode reporting as extensions — PACE is already attempted at the pin) | §12, F.2 |
| 6 | [enrollment-registry](specs/enrollment-registry/spec.md) | Tier-1 enrolment session, F.2 proof submission, registry states, witness refresh | §11.3, §12, App. F |
| 7 | [credentials](specs/credentials/spec.md) | Credential store, G.2 types, SD-JWT/mdoc/BRC-52 encodings, status, disclosure index | §11, C.1–C.3 |
| 8 | [presentation-brc103](specs/presentation-brc103/spec.md) | BRC-103/104 mutual auth, relationship contexts, certificate rules, NFC/WS | §8.2, §14 |
| 9 | [presentation-oid4vp](specs/presentation-oid4vp/spec.md) | OpenID4VP under HAIP (`vp_token` only; SIOP outside the v1.0 profile), DCQL, mdoc 18013-7 Annex C, WebAuthn pseudonyms | §14, §19 |
| 10 | [zk-presentations](specs/zk-presentations/spec.md) | §10.3 composed proof, predicates (G.R4), membership (G.R5/R6), verification | §10, §13, App. G |
| 11 | [consent-and-privacy](specs/consent-and-privacy/spec.md) | Per-disclosure consent UX, RP identity display, C.5 receipts, withdrawal | §15 |
| 12 | [device-management](specs/device-management/spec.md) | Multi-device provisioning, revocation freshness, proving-device mode | §8.9, §10.6 |
| 13 | [recovery-and-migration](specs/recovery-and-migration/spec.md) | Root backup/M-of-N restore, `s`-migration, pid-handover, successor DID | §8.6, §8.10 |
| 14 | [cdd-custody](specs/cdd-custody/spec.md) | Optional AML delegated-custody onboarding, grant keys, retrieval triggers | §10.10, C.6 |
| 15 | [conformance-and-benchmarks](specs/conformance-and-benchmarks/spec.md) | Vector families, negative cases, device benchmarks, release gates | §21, §23 |

Driving change with sequenced implementation tasks:
[`changes/build-rn-identity-wallet/`](changes/build-rn-identity-wallet/proposal.md).

## System context

```mermaid
flowchart LR
  subgraph Device["Phone (React Native app)"]
    UI[Consent & flow UX]
    CORE[identity-core TS SDK]
    CRED[(Credential & key store<br/>secure storage)]
    ZK[BLS12-381 JSI engine<br/>+ enrolment SNARK]
    NFC[expo-nfc-passport-reader<br/>+ camera OCR + JSI crypto]
    UI --- CORE
    CORE --- CRED
    CORE --- ZK
    CORE --- NFC
  end
  PASSPORT[(Passport chip<br/>eMRTD)]
  REG[[Enrolment registry<br/>multi-party, off-chain tag]]
  BRC[BRC-103 verifier<br/>BSV-native RP]
  EUDI[EUDI relying party<br/>OID4VP + HAIP]
  ISS[(Tier-2/3 issuer / qTSP)]
  CHAIN{{BSV ledger<br/>accumulators, status, DID txs}}
  PASSPORT <-- "BAC baseline · PACE attempted, mode unreported · AA = module extension" --- NFC
  CORE -- "F.2 proof + blind commitment" --> REG
  CORE <-- "presentation / challenge" --> BRC
  CORE <-- "OID4VP (vp_token only)" --> EUDI
  ISS -- "credential (OpenID4VCI)" --> CORE
  REG -- "checkpoints" --> CHAIN
  CORE -- "DID txs · §7 resolver HTTP" --> CHAIN
```

## The three values (read this first)

| Value | Lives | On the wire? | Role |
|-------|-------|--------------|------|
| `s` presentation secret (BLS12-381 scalar in `[1,r)`; deterministic from the root — no uniformity claim, quantified in `key-management`) | wallet only, recovered from root backup | **never to a verifier/RP** — only commitments/pseudonyms derived from it; holder-device pairing and backup move it under authenticated encryption (movement, not disclosure) | PRF input for `pid`; holder binding |
| `n` personhood nullifier (from doc number + MRZ + SOD hash) | wallet; the registry holds the **tag**, not raw `n` | **never sent raw, not even at enrolment** — enrolment submits `tag = PRF_n(...)`; raw `n` travels only as a hidden message of the blind BBS commitment | per-document uniqueness anchor |
| `pid = s·H2C(scope_RP)` | what a BSV-native RP stores | on BSV-native presentations to that RP; EU HAIP exchanges carry the WebAuthn-derived pseudonym by default, or `pid` only through the Phase-1 ZK extension when the verifier supports it — plain native claim flows ship neither | per-RP stable, cross-RP uncorrelated |

Getting these mixed up is the classic failure mode: anyone who has *read the
chip* can recompute `n`, so raw `n` or any `n`-derived value shown to an RP (or
typed into a registry record field beyond `tag`) becomes a join-key back to the
passport. The app must enforce this structurally (specs 3, 5, 6, 8, 9, 10), not
by convention.

## Reading order for the developer

1. `app-architecture` → module boundaries, phase flags.
2. `key-management` + `personhood-commitment` → the cryptographic substrate.
3. `did-bsv` → control anchor.
4. `passport-reading` → `enrollment-registry` → `credentials` → the Tier-1 happy path.
   Chip work rides the existing `expo-nfc-passport-reader` module — read its
   README's "What this does and does not prove" before coding verdict logic.
5. `presentation-brc103` + `presentation-oid4vp` + `zk-presentations` → presentations.
6. `consent-and-privacy` → the holder-facing contract for every disclosure.
7. `device-management`, `recovery-and-migration`, `cdd-custody` → lifecycle.
8. `conformance-and-benchmarks` → what must pass before any claim ships.

## Phase gating (Spec §23)

- **Phase 0 (build now):** keys, DIDs, isolated relationship contexts,
  document-authenticity self-read, credentials in linkable formats, BRC-103 +
  OID4VP baseline exchange, consent UX. *No unlinkability claim anywhere.*
  BRC-103 is not interoperable until the handshake-binding encoding is
  pinned (pack-level open item below).
- **Phase 1 (behind `phase1.enabled`):** BBS issuance/proofs, full §10.3
  statement, supported-AA enrolment, current-device checks, handover receipts,
  measured benchmarks + audit artifacts.
- **Phase 2:** delegated CDD profile and qualified (EU) interoperability —
  each with its own acceptance decision, not implied by Phase-1 enablement.
  CDD does not ship until the hybrid combiner and the per-relationship
  derivation are pinned (§8.12; change `add-pq-hybrid-key-agreement`).
- **Post-quantum track (beside the phases; change
  `add-pq-hybrid-key-agreement`):** once the combiner and the
  per-relationship derivation (and, for keyrings and BRC-103 payloads, the
  BRC-2 extension) are pinned, each phase's gate includes hybrid key
  agreement for the encryption paths it ships; until then those paths ship
  classical and declared not post-quantum. The successor credential suite
  (G.8) and post-quantum DID control are research items.

A runtime switch may **disable** a qualified capability but can never
**grant** one: qualification requires the reviewed suite revision, supported-
document matrix, independent audit, and benchmark results for the exact build
(conformance spec, "Corpus provenance and release evidence"; architecture,
"Phase-gated capabilities").

## Open items inherited from the whitepaper (G.7)

These are research/standardisation dependencies, **not** spec omissions. Each
affected capability marks the corresponding requirement OPEN.

| Open item (G.7) | Affects | Closed by |
|---|---|---|
| BBS / blind-BBS draft pins + message-set mapping + whether G.2's per-type, per-position generator DSTs replace or parameterize the drafts' generator procedure | 3, 6, 7, 10 | pinned draft revision + suite vectors (§21.2) |
| Composition route for G.R1–R6 | 10 | reviewed joint-Fiat-Shamir or committed-disclosure design |
| Constructions G.R2 / G.R6 / G.R8 (cross-base equality) | 6, 7, 10, 12, 13 | protocol review + vectors |
| Registry/issuer credential split + eviction install path of G.2, incl. the issuer-signed (`tag`, evidence reference) binding | 6, 7, 13 | review together with G.R2 + vectors |
| Accumulator scheme + witness updates | 6, 7, 10 | named scheme + refresh benchmarks |
| Issuer hiding | 10, 11 | accepted construction or documented issuer-visible anonymity bound |
| DID method type for BLS12-381 G1 keys | 4, 12 | method §4 amendment or profile registration — method v1.0 RC requires **secp256k1-only** verification methods; our BLS device entries are a declared deviation until pinned |
| `H_n`, `PRF_n`, `pid` encodings | 3, 5, 6 | circuit-pin bundle published (see derivation-vector table, specs 2–3) |
| secp256k1 + ML-KEM-768 hybrid combiner and encoding; per-relationship ML-KEM key derivation (§8.12) | 1, 2, 3, 7, 8, 11, 12, 13, 14, 15 | pinned combiner + derivation with vectors (§21.2); CDD (14) is not enabled before this closes |
| BRC-2 hybrid extension + ML-KEM-768 key in BRC-100 identity contexts (§8.12; gates keyrings and BRC-103 payloads, the BRC-2 row) | 7, 8 | a new BRC |
| DID method type for ML-KEM-768 `keyAgreement` entries (B.2) | 4 | method §4 amendment or profile registration, as for BLS device keys |
| Post-quantum DID control (§20.8) | 4 | external: `did:bsv` method change ([draft proposal](../docs/proposals/did-bsv-pq-control.md)), not this pack |
| Post-quantum successor suite (G.8, Mandala C-5) | all long-lived | research track, not a release gate; G.8 lists its entry criteria |

The last five rows come from change
[`add-pq-hybrid-key-agreement`](changes/add-pq-hybrid-key-agreement/proposal.md),
whose deltas reach `specs/` when it is archived.

Pack-level open item (not in G.7): the BRC-103 handshake binding extension
(authRequest encoding, `bsv-brc-bind-v1`/`bsv-brc-rebind-v1` tags, session-key
certification) is unpinned, so BRC-103 presentation that relies on it is
unavailable for interoperable use (spec 8). Closed by a pinned encoding with
vectors, owned by whoever owns the BRC-103 extension or this profile.

Until an open item closes, the affected mode MUST be marked *unavailable for
interoperable use* in capability declarations — it may exist behind flags for
research, never as a conformant surface (conformance spec, "Corpus provenance
and release evidence"). The rows from the change gate only the claims that
depend on them (G.7): until the combiner and the per-relationship derivation
(and, for keyrings and BRC-103 payloads, the BRC-2 extension) are pinned,
paths §8.12 marks Hybrid ship classical and are declared not post-quantum, while hybrid TLS and the
symmetric backup and at-rest paths do not wait; CDD is not enabled at all;
`did:bsv` stays available while post-quantum DID control is open; and G.8 is
not a release gate (Spec §8.12, §23).
