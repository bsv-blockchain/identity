# BSV Unified Identity: Zero-Knowledge Proofs, Design & Proof-of-Concept

**Status:** v0.4 documentation · Educational presentation circuit retained from v0.3; aligned to the September 2026 standards revision. The demo proves a predicate, scoped pseudonym and mock-registry membership. It omits production enrolment, current DID/device authorization, migration and CDD. Library/performance background is a July 2026 snapshot; no complete-system benchmark or certification is claimed.

This companion explains the presentation statement and provides a TypeScript prover, a Go verifier, library choices, and cross-language test vectors. It also distinguishes the demonstration's scope from production and certification requirements. References to "Spec §N" point to the standards proposal; version history is in the repository's CHANGELOG.md.

To run the demonstration, read the statement (§2), choose the stack (§3), then follow the build and test instructions (§§8-9). Security checks are in §§5 and 11. Registry integration and production requirements are separate (§§10 and 12); the certification discussion is in §4.

---

## 1. What we are proving, and what we are not

Spec §13 defines four capability layers: **(A)** selective disclosure, **(B)** attribute predicates, **(C)** multi-show unlinkable presentation, **(D)** a single succinct proof of the whole statement including, for the free Tier-1 self-read, verifying the passport's ICAO 9303 passive-authentication signature chain *in-circuit*.

Layer-D enrolment is computationally expensive (millions of constraints to verify an RSA/ECDSA document-signer signature inside a circuit). The design deliberately **amortizes** it: prove the passport once at enrolment, register the resulting commitment in an anchored enrolment registry, and thereafter every presentation is a cheap proof over that registry. This PoC implements an educational **presentation subset**, and *mocks* the enrolment proof by fabricating a registry entry where the issuer/passport proof would go. The registry itself (a Poseidon Merkle tree of active commitments) is modelled for real, because the presentation proves membership in it. That isolates the predicate-plus-pseudonym-plus-membership mechanics (Layers A/B plus the pseudonym) so they can be proven out end-to-end, in the exact TS-prover / Go-verifier split a BSV deployment would use, without first solving the passport circuit.

**In scope:** prove, in zero knowledge, that the holder (a) holds a credential committing to their secret and attributes, (b) that credential is a member of the anchored enrolment registry, without revealing *which* member, (c) satisfies a predicate (age ≥ 18) without revealing the underlying attribute, and (d) derives a pseudonym stable for one relying party and unlinkable across relying parties, revealing only the pseudonym and the truth of the predicate.

**Out of scope:** authentic enrolment (passport/issuer proof), AA chip freshness, live registry admission/consensus, credential expiry/status, current DID/device authorization, isolated BRC-103 wallet contexts, exact-transition handover, CDD provisioning and hardware custody. In particular, this demo accepts knowledge of `s` and a witness without the production device signature. It MUST NOT be used as a production verifier or described as implementing Spec §10.3. Its v1 commitment omits the v2 `holderBinding`; the existing code and KATs intentionally remain an educational subset.

**Presentation privacy.** No `n`-derived value appears in a presentation. A public value such as `nym = PRF(n, scope)` would let anyone who had read the chip compute the holder's identifiers for every public scope. Border agencies, airlines, hotels, or passport thieves could then join service records to the passport identity. Uniqueness is enforced at enrolment as one active registration per passport document (Spec §10.7; §10 below). Presentations reveal only `pid`, which uses the wallet-held secret `s` and cannot be recomputed from passport data.

---

## 2. The statement, precisely

Let `PRF` be a SNARK-friendly pseudo-random function (Poseidon over the proof field), with distinct domain-separation tags per use (registry in §9). The holder has a wallet-held **presentation secret** `s` (derived from the root secret, Spec §8.4), a **personhood nullifier** `n` (fixed at enrolment; a one-way function of passport identity, namely document number, MRZ, and SOD hash, and *not secret*, Spec §8.4), and credential attributes (here, date of birth `dob`).

**Public inputs** (agreed by prover and verifier): `root`, the current root of the anchored enrolment registry (a Poseidon Merkle tree over active credential commitments, §10); `scope`, a canonical hash of the relying party's *authenticated* identity, **derived by the wallet, never accepted from the verifier** (a verifier that could choose its own scope string could share it with another and collect identical `pid`s, Spec §14.2); `threshold`, the newest `dob` that is still ≥ 18 today, computed by the verifier (§2.1); and `nonce`, the verifier's freshness challenge, derived from the session transcript (§8.5).

**Public outputs** (revealed): `pid`, the scoped pseudonym. Nothing else.

**Private witness** (never revealed): `s`, `dob`, `n`, the commitment blinding `salt`, and the Merkle path (`siblings`, `pathIndex`) locating the holder's commitment `C` in the registry. `C` is witness data: revealing the same `C` at every presentation would let colluding relying parties link a holder across scopes regardless of everything else.

The circuit enforces:

- **R1, credential opening:** `C = PRF(DS_COMMIT, s, dob, n, salt)`, computed in-circuit from the witness.
- **R2, predicate:** `dob ≤ threshold` ⇔ age ≥ 18. Only the *truth* of this is revealed, never `dob`.
- **R3, scoped pseudonym:** `pid = PRF(DS_PID, s, scope)`. Stable for a scope, one-way, uncorrelated across scopes, and *not* derivable from `n`.
- **R4, registry membership:** the Merkle path authenticates `C` under the public `root`. The proof shows *a* registered credential is being presented without showing *which*.
- **R5, freshness:** the proof is bound to `nonce` (see §8.1 for how, and why the verifier still does the real work).

The `s` / `n` separation prevents passport readers from deriving `pid`. The production registry adds one active entry per document tag in a declared domain; this is distinct from persistent account uniqueness. Replacement or re-registration with a fresh `s` creates fresh pseudonyms and can evade a previous account ban (Spec §10.7).

```mermaid
flowchart TB
  subgraph Wallet["TypeScript prover (on device)"]
    W["private: s, dob, n, salt,<br/>C, Merkle path"] --> P["Groth16 prove<br/>(snarkjs, wasm)"]
    PUB["public: root, scope, threshold, nonce"] --> P
    P --> PR["proof + pid"]
  end
  subgraph Server["Go verifier (overlay / Teranode service)"]
    PR --> V["verify proof<br/>(pure-Go Groth16)"]
    V --> CK["around-the-proof checks:<br/>signals canonical? root current?<br/>scope? threshold=today-18y?<br/>nonce fresh + transcript-bound?"]
    CK --> OK["accept / reject"]
  end
```

### 2.1 `dob` and `threshold` canonicalization

"Days since epoch" hides real interoperability failures: two-digit MRZ years, partial birthdates, timezones, and leap days all produce cross-implementation `pid`-breaking mismatches or false age rejections if left to each implementer. Normative rules:

- **Encoding.** `dob` is the number of whole days from 1970-01-01 to the date of birth in the proleptic Gregorian calendar; no timezone applies to a calendar date. (`1990-01-01` → `7305`.)
- **MRZ century.** MRZ dates carry two-digit years. Resolve the century so the resulting birth date is the latest one not after the document's issue date; where DG11 carries a full birth date, DG11 wins.
- **Partial dates.** Some documents carry `YYMM00` or `YY0000` birthdates. Missing day or month is filled with the **latest** possible value (month `12`, last day of month), the conservative direction: a holder with a partial date is never treated as older than they can be proven to be. Implementations MUST flag partial-date credentials in credential metadata.
- **Threshold.** The verifier computes `threshold` as today's date in UTC minus 18 years, same calendar; if the subtraction lands on a nonexistent Feb 29, use Feb 28. The predicate `dob ≤ threshold` then accepts exactly the holders whose 18th birthday is today or earlier, with the Feb-29-born attaining age on Mar 1 of non-leap years. That is one day later than jurisdictions that count Feb 28, i.e. one day conservative in the verifier's favour, which is the only acceptable direction for age gating.
- **Vectors.** `1990-01-01` → `7305`. `2008-07-10` → `14070`; on 2026-07-10 (UTC), `threshold = 2008-07-10 → 14070`, so a holder born `2008-07-10` passes (`14070 ≤ 14070`) and one born `2008-07-11` (`14071`) fails. On 2026-02-28, `threshold = 2008-02-28 → 13937`, so a holder born `2008-02-29` (`13938`) fails and passes from 2026-03-01 (`threshold = 2008-03-01 → 13939`).

---

## 3. Choosing a proving system for the PoC

The binding constraint is **prove in TypeScript on the device, verify in Go on the server.** That rules out anything without a real prover in one language and a verifier in the other, over a matching curve and serialization.

**Track A, general-purpose SNARK (Circom + Groth16 on BN254). Used by this PoC.** Circom is the de-facto circuit language; snarkjs is a pure-JS/wasm prover that runs on-device; and there are pure-Go verifiers that accept snarkjs proofs verbatim (§7). Groth16 gives proofs of roughly 128 to 256 bytes and constant-time verification. Its cost is a per-circuit trusted setup (§8.3). This track proves the *genuine* ZK predicate (`dob → age≥18` inside the circuit), the pseudonym derivation, and the registry membership directly, which is exactly Spec §13 Layer B plus the pseudonym, over a set-membership statement.

**Track B, anonymous credentials (BBS + per-verifier pseudonyms).** BBS signatures give selective disclosure with multi-show unlinkable presentations; the CFRG "BBS per-verifier linkability" draft adds a pseudonym constant for one prover↔verifier pair and unlinkable across verifiers, i.e. `pid` as a native primitive. This is the ETSI/ARF-catalogued direction (Spec §19.4). Limitation: predicates like age ≥ 18 are not native. The standards-track workaround is an issuer-provided `age_over_18` boolean claim, selectively disclosed (the ISO mDL / EUDI approach), rather than a range proof, and registry membership is likewise outside the base scheme. Both BBS and its pseudonym mechanism are IRTF *drafts*; implementations are early and cross-vendor interop needs care.

> **Decision log: why Groth16/Circom for the PoC.**
> - *Smallest proofs, constant-time verify.* Groth16 proofs are 3 group elements (roughly 128 to 256 B) and verify in constant time regardless of circuit size, which suits a server verifying many presentations and a bandwidth-limited wallet.
> - *Only turnkey TS-prove → Go-verify path today.* snarkjs proves in wasm on-device; iden3's pure-Go verifier consumes those proofs unchanged (§7). No other stack gives that split out of the box right now.
> - *Genuine predicate ZK.* Track A proves `age≥18` from `dob` in-circuit, demonstrating Layer B rather than sidestepping it with a pre-issued boolean.
> - *Accepted cost:* a per-circuit trusted setup (§8.3) and BN254 (not post-quantum, §12.1). Both are addressed on the production roadmap by moving to a universal-setup (PLONK) or transparent (Halo2/STARK) system.

> - *Not chosen for shipping:* Circom/snarkjs are GPL-3.0. For a shipped wallet, prefer a permissive stack (§7).

**Shipped-wallet recommendation (read §7 before choosing).** For anything distributed in a wallet binary, prioritize **permissive-licensed** tooling: Noir (MIT/Apache-2.0) on the prover side, and/or gnark (Apache-2.0). **Noir and gnark are not a drop-in prover/verifier pair.** Noir's mainstream backend is Barretenberg (verified by `bb`, not by gnark); a community backend (`lambdaclass/noir_backend_using_gnark`) bridges Noir's ACIR to gnark (PLONK working, Groth16 WIP) but is experimental. So the permissive path is real but less turnkey than the GPL Circom/snarkjs → pure-Go-iden3 path used here. Build the PoC on Track A for interop; plan the shipped wallet on Noir (permissive), tracking the Noir→Go verification tooling.

---

## 4. Certification scope

For the library snapshot described in this paper, **no zero-knowledge proving library is FIPS-140-validated, Common Criteria-certified, or on any eIDAS trusted list, for any scheme, in any language.** FIPS validation covers cryptographic *primitives and modules*: SHA-2/SHA-3, ECDSA, RSA, AES, HMAC, the DRBG, and now the post-quantum signatures ML-DSA and SLH-DSA (FIPS 204/205) and ML-KEM (FIPS 203). It does not cover Groth16, PLONK, Halo2, STARKs, Bulletproofs, BBS+, or Poseidon. Common Criteria certifies *products* against protection profiles (secure elements, the EUDI wallet's secure cryptographic device); the ZK proving code is not that boundary. ETSI TR 119 476, the reference the ARF points to, is a *survey* of selective-disclosure and ZK schemes, not a certification.

Requiring a certified ZK library is, in 2026, unsatisfiable as literally stated. The defensible architecture that gets as close as the state of the art allows:

1. **Keep the certified crypto inside the certified boundary.** Key generation, ECDSA/EdDSA signing, hashing, and randomness happen in the FIPS/CC-certified secure element (the wallet's WSCD). This is also the direct answer to the documented EU concern that early wallet pilots failed for not protecting key material in certified hardware (Spec §18.5).
2. **Treat the ZK proof as an application-layer computation *about* those certified operations, outside the certified boundary.** The circuit proves statements over commitments to values the certified module produced or signed. A proof is *publicly verifiable*: its soundness rests on the proving system and the circuit, not on trusting the prover's library or device. An attacker who replaces the prover cannot forge an accepted proof of a false statement, so the prover library need not be certified for the *verifier's* guarantee to hold.
3. **Harden the part certification would otherwise cover, circuit soundness, with audit and formal verification.** The dominant real-world ZK failure is the *under-constrained circuit*. Use static analyzers built for exactly this: `circomspect`, and the formal tools `Picus` and `Ecne`; for Noir, the `NAVe` line of ACIR formal verification. Pair with an independent audit. This is the practical substitute for "certified" until an eIDAS ZK certification regime exists, which the ARF's post-launch ZKP track is expected to move toward but has not delivered.
4. **Prefer primitives with a certification story where you have a choice.** Verification-side hashing and signature checks inside the certified module should use FIPS-validated implementations; where the roadmap needs post-quantum, ML-DSA (FIPS 204) is the certified target for the signing key, with the ZK layer proving over its outputs (§12.1).

For this repo: the PoC uses **audited, widely-deployed** libraries and treats formal certification as an outstanding production requirement.

---

## 5. Security properties, threat model & revocation

**Threat model and limits.** The small circuit hides its witness and demonstrates scoped pseudonyms under sound proof-system and correctly authenticated public-input assumptions. It does not authenticate real enrolment, a current device, or the transport identity. Full-transcript unlinkability requires isolated relationship BRC-103 contexts, and production authentication needs Spec §10.3(g)'s hidden current-device signature. A copied `s` and witness can satisfy this demo, including after a device is removed. Registry operators and their private evidence remain trust dependencies; network metadata is outside the ZK guarantee.

| Property | Mechanism | Holds against |
|---|---|---|
| Cross-scope unlinkability of the proof's hidden witness | Scoped `pid`, hidden `C` | Pooled proof inputs/outputs under fixed shared policies; excludes unprofiled transport metadata |
| Attribute privacy | ZK; only the predicate's truth is revealed | the verifier; a network observer |
| Soundness / pseudonym unforgeability | Groth16 soundness + fully-constrained circuit | a malicious prover |
| Active-registration uniqueness (production only) | One active entry per tag in a declared registry | Admission is mocked here; sequential resets, multiple documents/providers and stale-root overlap remain limits |
| Passport-reader ≠ pseudonym-holder | no `n`-derived value revealed at presentation; `pid` keyed by `s` only | someone who recomputed `n` (residual: can test enrolment existence, above) |
| Replay resistance | transcript-derived `nonce` binding + verifier single-use tracking (§8.5) | proof replay; relay to a different RP |
| Predicate integrity | verifier sets and checks `threshold` itself | a prover lying about age |
| **Not covered** | Outside this demo | Real enrolment; device/DID revocation; recovery; full-transport privacy; hardware custody; CDD; network correlation |

**Revocation sketch.** Two complementary mechanisms, deliberately layered because unlinkability constrains what is possible:

- *Registration-level (global) revocation* happens at the enrolment registry: revoking or evicting a registration removes its `C` from the active set, the registry root changes, and every future presentation by that credential fails the R4 membership check. That is global de-recognition without linking the holder's scopes. Issuer-attested tiers can layer a status list or accumulator on top (Spec §11, §13.5).
- *Per-scope blocking* keys a deny list to `pid` while `s` is unchanged. A holder who legitimately replaces or re-registers with a fresh `s` gets a new `pid`; the old ban is not forced to follow. Do not describe this as a persistent document/person ban.
- *Cross-scope enforcement:* you **cannot** globally block a *person* across scopes by correlating their scoped values, because unlinkability forbids it by construction. Global de-recognition is done at the enrolment anchor (evict the registration), never by correlating per-scope identifiers. This is the same "de-recognition, not correlation" stance as the wider design.

Registry roots may be anchored on BSV; RP account and `pid` block lists stay in the RP's off-chain store. Production DID/device revocation additionally requires Spec §10.3(g), which the example circuit does not implement.

**Proof bytes are not identifiers.** Groth16 proofs are re-randomizable: anyone can produce a different-looking valid proof of the same statement without the witness. Proof bytes MUST NOT be used as a uniqueness, deduplication, or anti-replay handle anywhere in the stack, not by verifiers and not by overlay indexers. Freshness comes from the verifier's single-use nonce; account identity comes from `pid`; nothing else about a presentation is stable, and nothing else may be treated as if it were.

---

## 6. Performance (estimated; KATs measured)

These are **order-of-magnitude estimates for the small presentation circuit** below (roughly 1.5k to 2k R1CS constraints at the demo depth 3; a production registry depth of about 32 adds about 29 more Poseidon(2) levels, landing around 9k to 12k), not measurements on your hardware. Run the benchmark in §9 on the target device. They are *not* the enrolment (Layer D passport) circuit, which is millions of constraints and takes seconds to tens of seconds, one time.

| Metric | Estimate | Notes |
|---|---|---|
| R1CS constraints | ~1.5-2k (depth 3) / ~9-12k (depth 32) | Poseidon(5) + Poseidon(3) + DEPTH× Poseidon(2) + 2× Num2Bits(32) + LessEqThan |
| Proof size (Groth16, BN254) | ~128-256 B | 2×G1 + 1×G2; JSON encoding is larger; independent of depth |
| Proving, snarkjs (wasm), laptop | ~0.1-0.5 s | includes witness generation; scales with depth |
| Proving, snarkjs (wasm), phone | ~0.5-2 s | device-dependent |
| Proving, rapidsnark (native), phone | ~50-300 ms | rapidsnark is ~4-10× faster than snarkjs (§8.4) |
| Verification (Go, pairing-based) | **~1-3 ms** | 3 pairings + a small MSM; constant in depth; **not** sub-microsecond |
| Verify throughput | ~hundreds to 1,000 /s/core | constant-time per proof |

Groth16 verification is *constant-time* but pairing-dominated, so it lands in **low single-digit milliseconds**, not nanoseconds. If you need sub-millisecond or batched verification, that is a reason to evaluate a different system (batched STARK verification, for instance), not a property Groth16-on-BN254 will give you.

**Measured cross-language anchor:** the Poseidon KAT vectors in §9 were computed in-container with `circomlibjs` and are reproduced by the Go side with `go-iden3-crypto/poseidon` (same canonical BN254 parameters). These vectors cover the registry tag and Merkle node chain and test that both implementations use the same parameters.

---

## 7. Libraries

These are candidate libraries, not a pinned production dependency manifest. The examples already reuse iden3 verification and Poseidon code. The [reuse decision record](docs/adr/0001-private-credential-reuse.md) requires version-specific license, interface, setup and audit evidence before production selection; a library's review does not cover this proposal's full composition. The [evidence plan](docs/identity-evidence-plan.md) tracks the full-profile tests and benchmarks, which this educational demo does not satisfy.

Status labels: *audited* = has ≥1 public third-party security audit; *reference* = maintained but not independently audited; *draft-stage* = implements an IRTF/ETSI draft, expect churn. None are FIPS/CC/eIDAS certified (§4).

### TypeScript (on-device prover)

| Library | Role | Scheme / curve | License | Status |
|---|---|---|---|---|
| `circom` (compiler) | compile circuit → R1CS + wasm | R1CS | GPL-3.0 | de-facto standard |
| `snarkjs` | prove + verify (wasm) | Groth16 / PLONK / FFlonk, BN254 | GPL-3.0 | reference; very widely deployed |
| `circomlibjs` | witness-side Poseidon/EdDSA helpers | BN254 | GPL-3.0 | reference |
| `@mattrglobal/bbs-signatures` | BBS+ prove/verify (Track B) | BBS+, BLS12-381 | Apache-2.0 | audited; scheme is draft-stage |
| `@noir-lang/noir_js` + `bb.js` | prove (permissive alternative) | UltraHonk, BN254/grumpkin | MIT / Apache-2.0 | maturing; permissive |

### Go (server-side verifier)

| Library | Role | Scheme / curve | License | Status |
|---|---|---|---|---|
| `github.com/iden3/go-rapidsnark/verifier` | verify snarkjs proofs (pure Go) | Groth16, BN254 | Apache-2.0 / MIT | maintained; used in Polygon ID's auth stack |
| `github.com/iden3/go-circom-prover-verifier` | verify (and prove) Circom proofs, pure Go | Groth16, BN254 | GPL-3.0 | works; lighter maintenance |
| `github.com/consensys/gnark` | prove + verify (audited, heavyweight) | Groth16 / PLONK, BN254 & others | Apache-2.0 | audited; native format, bridge with `gnark-to-snarkjs` |
| `github.com/iden3/go-iden3-crypto/poseidon` | Poseidon (KAT reproduction, §9) | BN254 | Apache-2.0 / MIT | reference; matches circomlib params |
| `github.com/hyperledger/aries-framework-go` (bbs12381g2pub) | BBS+ verify (Track B) | BBS+, BLS12-381 | Apache-2.0 | draft-stage scheme; confirm current module path |

**Wallet distribution and licensing.** Circom, snarkjs, circomlibjs, and iden3's `go-circom-prover-verifier` are **GPL-3.0**. Circuits and proofs you author are your own artifacts, but bundling GPL code into a distributed wallet binary pulls GPL obligations into that binary. If those obligations are unsuitable for the wallet, the permissive options are:

- **Prover:** Noir (`noir_js` + `bb.js`), MIT/Apache-2.0.
- **Verifier:** `go-rapidsnark/verifier` (Apache-2.0/MIT) for the Circom path, or `gnark` (Apache-2.0) for a gnark-native path.
- **Prover/verifier compatibility:** Noir's proofs are verified by Barretenberg, not by gnark, so "Noir prover + gnark verifier" is not a drop-in pair. Bridging them means the experimental `noir_backend_using_gnark` (ACIR→gnark) or wrapping `bb` from Go. A fully permissive, fully turnkey TS-prove/Go-verify path does not yet exist; the stated choice for a shipped wallet is Noir-permissive with a Barretenberg-based Go verification shim, tracked as the tooling matures.

---

## 8. Building the PoC

```
zk-poc/
  circuits/presentation.circom
  scripts/mock-enrolment.mjs        # fabricates a registry entry + demo registry
  prover-ts/prove.ts                # on-device prover (TypeScript)
  verifier-go/main.go               # server-side verifier (Go)
  test/e2e.sh                       # §9 end-to-end script
  test/kat.json                     # §9 known-answer vectors
```

### 8.1 The circuit

The PoC instantiates the registry tree at `DEPTH = 3` (8 leaves) so the §9 vectors stay printable; a production registry runs the same template at depth about 32. Phase-2 keys are depth-specific (§8.3).

```circom
pragma circom 2.1.9;

include "poseidon.circom";     // circomlib
include "comparators.circom";  // circomlib: LessEqThan
include "bitify.circom";       // circomlib: Num2Bits (range checks)

// Registry membership: authenticate `leaf` under `root` along a Merkle path.
// Node hash is untagged 2-arity Poseidon — the fixed registry convention (§9).
template MerkleInclusion(DEPTH) {
    signal input leaf;
    signal input siblings[DEPTH];
    signal input pathIndex[DEPTH];  // 0: current node is the left child; 1: right
    signal output root;

    signal cur[DEPTH + 1];
    cur[0] <== leaf;
    component h[DEPTH];
    for (var i = 0; i < DEPTH; i++) {
        pathIndex[i] * (1 - pathIndex[i]) === 0;   // booleanity — soundness, not decoration
        h[i] = Poseidon(2);
        h[i].inputs[0] <== cur[i] + pathIndex[i] * (siblings[i] - cur[i]);
        h[i].inputs[1] <== siblings[i] + pathIndex[i] * (cur[i] - siblings[i]);
        cur[i + 1] <== h[i].out;
    }
    root <== cur[DEPTH];
}

// Presentation proof (enrolment proof mocked; registry modelled).
// Reveals only: pid and the truth of (age >= 18). Nothing else — not C, and
// no n-derived value (see §1 for why both of those are now witness-side).
template Presentation(DEPTH) {
    // private witness
    signal input s;                    // presentation secret (wallet-only, from root secret)
    signal input dob;                  // date of birth, days since 1970-01-01 (§2.1)
    signal input n;                    // personhood nullifier (fixed at enrolment; not secret)
    signal input salt;                 // commitment blinding
    signal input siblings[DEPTH];      // Merkle path to the holder's registry leaf
    signal input pathIndex[DEPTH];

    // public inputs
    signal input root;      // current enrolment-registry root (anchored, §10)
    signal input scope;     // canonical hash of the relying-party identity
    signal input threshold; // newest dob still >= 18 today (verifier-set, §2.1)
    signal input nonce;     // verifier freshness challenge (transcript-derived, §8.5)

    // public outputs
    signal output pid;      // scoped pseudonym

    var DS_COMMIT = 0;      // domain-tag registry: §9. Tag 2 (v0.2 nym) is retired.
    var DS_PID    = 1;

    // --- Range checks (see §11: this is a soundness requirement, not decoration) ---
    // LessEqThan(k) is only sound when BOTH inputs are known to be in [0, 2^k).
    // Field elements are ~254 bits; without these bounds a prover could choose a
    // `dob` that, reduced mod p, appears small and slips past the age check.
    // Num2Bits(32) forces dob and threshold into [0, 2^32) before comparison.
    component rDob = Num2Bits(32); rDob.in <== dob;
    component rThr = Num2Bits(32); rThr.in <== threshold;

    // R1: credential opening  C == Poseidon(DS_COMMIT, s, dob, n, salt)
    component commit = Poseidon(5);
    commit.inputs[0] <== DS_COMMIT;
    commit.inputs[1] <== s;
    commit.inputs[2] <== dob;
    commit.inputs[3] <== n;
    commit.inputs[4] <== salt;

    // R2: predicate  age >= 18  <=>  dob <= threshold
    component le = LessEqThan(32);
    le.in[0] <== dob;
    le.in[1] <== threshold;
    le.out === 1;

    // R3: pid = Poseidon(DS_PID, s, scope)
    component pidH = Poseidon(3);
    pidH.inputs[0] <== DS_PID;
    pidH.inputs[1] <== s;
    pidH.inputs[2] <== scope;
    pid <== pidH.out;

    // R4: registry membership — C is authenticated under the public root and
    // never revealed. Which leaf is presented stays hidden inside the witness.
    component inc = MerkleInclusion(DEPTH);
    inc.leaf <== commit.out;
    for (var i = 0; i < DEPTH; i++) {
        inc.siblings[i] <== siblings[i];
        inc.pathIndex[i] <== pathIndex[i];
    }
    root === inc.root;

    // R5: nonce binding (see §11). In Groth16 every PUBLIC input is already bound
    // to the proof by the verification equation, so a proof made for one `nonce`
    // fails verification if presented with another. The constraint below simply
    // forces the compiler to retain the signal in the R1CS; it is defensive, not
    // the source of freshness. The real anti-replay guarantee is the verifier
    // issuing a single-use, time-boxed, transcript-derived nonce and rejecting
    // reuse (§8.5, §11).
    signal nonceBound;
    nonceBound <== nonce * nonce;
}

component main {public [root, scope, threshold, nonce]} = Presentation(3);
```

### 8.2 Mock enrolment (stands in for the issuer / passport proof, not the registry)

```js
// scripts/mock-enrolment.mjs   —  run:  node scripts/mock-enrolment.mjs > input.json
import { buildPoseidon } from "circomlibjs";

const poseidon = await buildPoseidon();
const F = poseidon.F;
const H = (arr) => F.toObject(poseidon(arr.map(BigInt)));

const DS_COMMIT = 0n, DS_TAG = 3n;
const s    = 123456789n;   // wallet secret (demo)
const n    = 987654321n;   // personhood nullifier (demo; production: Spec §8.4 derivation)
const salt = 424242n;      // blinding
const dob  = 7305n;        // days since 1970-01-01, i.e. 1990-01-01 (§2.1)

// threshold = today (UTC) minus 18 years, as days since epoch (§2.1)
const now = new Date();
const t = new Date(Date.UTC(now.getUTCFullYear() - 18, now.getUTCMonth(), now.getUTCDate()));
const threshold = BigInt(Math.floor(t.getTime() / 86400000));

const C   = H([DS_COMMIT, s, dob, n, salt]);
const tag = H([DS_TAG, n]);   // enrolment-registry uniqueness key (§10) — anchored, never presented

// Demo registry: depth-3 Poseidon Merkle tree, C at index 0, empty leaves = 0.
const DEPTH = 3;
let cur = C, siblings = [], pathIndex = [];
let empty = 0n;
for (let i = 0; i < DEPTH; i++) {
  siblings.push(empty); pathIndex.push(0n);          // C sits leftmost
  cur = H([cur, empty]);
  empty = H([empty, empty]);
}
const root = cur;

process.stdout.write(JSON.stringify({
  s: s+"", dob: dob+"", n: n+"", salt: salt+"",
  siblings: siblings.map(String), pathIndex: pathIndex.map(String),
  root: root+"", scope: "1122334455", threshold: threshold+"", nonce: "0"
}, null, 2));
// In production the registry entry {C, tag, proof-ref} is NOT fabricated: it is
// created by a publicly verifiable Layer-D enrolment proof (Tier 1) or an issuer
// attestation (Tier 2/3), and the overlay enforces one active entry per tag (§10).
```

### 8.3 Compile + trusted setup (Groth16)

```bash
npm i circomlib snarkjs circomlibjs     # circom compiler is a separate Rust binary

circom circuits/presentation.circom --r1cs --wasm --sym \
  -l node_modules/circomlib/circuits -o build

# Phase 1 (universal). For the PoC a local single contribution is fine.
snarkjs powersoftau new bn128 14 build/pot14_0.ptau -v
snarkjs powersoftau contribute build/pot14_0.ptau build/pot14_1.ptau --name="poc" -v
snarkjs powersoftau prepare phase2 build/pot14_1.ptau build/pot14_final.ptau -v

# Phase 2 (circuit-specific).
snarkjs groth16 setup build/presentation.r1cs build/pot14_final.ptau build/pp_0.zkey
snarkjs zkey contribute build/pp_0.zkey build/pp_final.zkey --name="poc2" -v
snarkjs zkey export verificationkey build/pp_final.zkey build/verification_key.json
```

> **Trusted-setup warning: do not ship the PoC keys.** A single-contribution Groth16 setup is fine for *testing* but gives **no** security in production: whoever ran the ceremony holds toxic waste that lets them forge proofs. A real deployment needs one of:
> - a **multi-party ceremony** (many independent contributors; security holds as long as *at least one* discarded their secret), the standard for shipped Groth16 systems; or
> - a **universal setup** (PLONK: one reusable SRS across circuits, still ceremony-based but not per-circuit); or
> - a **transparent system** with *no* setup and *no* toxic waste (Halo2, STARKs), which also doubles as the quantum-readiness path (§12.1).
>
> Phase-2 keys are circuit-specific: any change to the circuit, including the registry `DEPTH`, invalidates them and requires a fresh ceremony. Never reuse PoC `.zkey` files in production.

### 8.4 TypeScript prover (on device)

```ts
// prover-ts/prove.ts
import * as snarkjs from "snarkjs";
import fs from "node:fs";

const input = JSON.parse(fs.readFileSync("input.json", "utf8")); // §8.2 output + session scope/threshold/nonce

const { proof, publicSignals } = await snarkjs.groth16.fullProve(
  input,
  "build/presentation_js/presentation.wasm",
  "build/pp_final.zkey"
);

const vkey = JSON.parse(fs.readFileSync("build/verification_key.json", "utf8"));
console.log("self-verify:", await snarkjs.groth16.verify(vkey, publicSignals, proof));

// publicSignals order = [ pid, root, scope, threshold, nonce ]  (outputs first)
fs.writeFileSync("proof.json", JSON.stringify(proof));
fs.writeFileSync("public.json", JSON.stringify(publicSignals));
```

> **Faster native proving on mobile: rapidsnark.** `snarkjs` proving is wasm and portable but slow; **rapidsnark** (iden3, C++/assembly) is roughly 4 to 10 times faster and is the usual choice for on-device proving at scale. Use the platform wrappers, `iden3/android-rapidsnark` (Kotlin) and the iOS build of `iden3/rapidsnark`, on the prover side; on a Go server the CGO wrapper `iden3/go-rapidsnark/prover` proves, while its `verifier` subpackage verifies in pure Go. For this small presentation circuit snarkjs is already sub-second; rapidsnark matters much more for the heavy enrolment circuit (§12).

### 8.5 Go verifier (server)

```go
// verifier-go/main.go
package main

import (
	"encoding/json"
	"fmt"
	"math/big"
	"os"

	"github.com/iden3/go-rapidsnark/types"
	"github.com/iden3/go-rapidsnark/verifier"
)

// BN254 scalar-field modulus r: every public signal MUST be a canonical
// representative in [0, r). snarkjs emits decimal strings; a verifier that
// accepts values >= r accepts ALIASED inputs (x and x+r verify identically)
// — see the negative KAT vector in §9.
var rMod, _ = new(big.Int).SetString(
	"21888242871839275222246405745257275088548364400416034343698204186575808495617", 10)

func canonical(sigs []string) bool {
	for _, s := range sigs {
		v, ok := new(big.Int).SetString(s, 10)
		if !ok || v.Sign() < 0 || v.Cmp(rMod) >= 0 {
			return false
		}
	}
	return true
}

func main() {
	vkey, _ := os.ReadFile("build/verification_key.json")
	proofRaw, _ := os.ReadFile("proof.json") // snarkjs proof: pi_a, pi_b, pi_c, protocol
	pubRaw, _ := os.ReadFile("public.json")
	var pub []string
	_ = json.Unmarshal(pubRaw, &pub)

	// 0) Canonical-range check — BEFORE anything else touches the signals.
	if len(pub) != 5 || !canonical(pub) {
		fmt.Println("REJECT: non-canonical or malformed public signals")
		return
	}

	var pd types.ProofData
	_ = json.Unmarshal(proofRaw, &pd) // struct tags map snarkjs field names
	zkp := types.ZKProof{Proof: &pd, PubSignals: pub}

	// 1) Cryptographic check.
	if err := verifier.VerifyGroth16(zkp, vkey); err != nil {
		fmt.Println("REJECT: invalid proof:", err)
		return
	}

	// 2) Around-the-proof checks — the proof is necessary, NOT sufficient.
	//    pub = [pid, root, scope, threshold, nonce]
	pid, root, scope, threshold, nonce := pub[0], pub[1], pub[2], pub[3], pub[4]
	_ = pid // account identity for this scope; blocked/rate-limited RP-locally (§5)
	if !currentRegistryRoot(root) || scope != expectedScope() ||
		threshold != todayMinus18y() || nonce != issuedNonce() {
		fmt.Println("REJECT: proof valid but context checks failed")
		return
	}
	fmt.Println("ACCEPT")
}
```

The `nonce` the verifier issues MUST be single-use, time-boxed, and **transcript-derived**: `nonce = H(scope ‖ verifier identity key ‖ holder's per-RP presentation key ‖ verifier random challenge)`, computed over the mutually authenticated session (BRC-103 identity keys; on the OpenID4VP path, the protocol's native `client_id`/`nonce`/audience and signed-request or verifier-attestation binding, since OID4VP defines no generic TLS channel binding). This binds the proof to the transport identity presenting it. Without it, a malicious app that obtains a victim's valid proof can relay it over its own authenticated session (Spec §14.4, now a MUST). `currentRegistryRoot` accepts the overlay's current anchored root (or a recent checkpoint within the verifier's staleness policy, §10).

> Pin the `go-rapidsnark` version and check `types.ProofData` field names / `VerifyGroth16` signature against that release. `iden3/go-circom-prover-verifier` is a pure-Go alternative with no `go-rapidsnark` dependency; `gnark` is the audited heavyweight if you convert formats with `gnark-to-snarkjs`.

### 8.6 What success looks like

A valid run yields a proof of roughly 128 to 256 bytes, sub-second proving (this small circuit), 1 to 3 ms verification in Go, and: an identical `pid` across repeated presentations to the same `scope`, a *different* `pid` when `scope` changes, and rejection when `dob > threshold`, when `nonce` is stale or transcript-mismatched, when any public signal is ≥ the field modulus, or when the Merkle path does not authenticate against the registry root the verifier holds.

---

## 9. End-to-end test & known-answer vectors

Cross-language trust rests on both stacks computing the *same field elements*. The vectors below were **computed in-container with `circomlibjs`** (BN254 Poseidon) for the fixed inputs shown, and are reproduced by the Go side with `go-iden3-crypto/poseidon` (identical canonical parameters). Commit them as `test/kat.json` and assert against them in CI.

**Domain-separation tag registry (normative, Spec Appendix C).** Tags are single field constants; the registry, not ad-hoc choice, assigns them. Once a tag is retired it is never reused for a different purpose.

| Tag | Value | Use |
|---|---|---|
| `DS_COMMIT` | `0` | credential commitment (R1) |
| `DS_PID` | `1` | scoped pseudonym (R3) |
| (none) | `2` | **retired** (v0.2 `nym`; never reuse) |
| `DS_TAG` | `3` | enrolment-registry uniqueness tag (§10) |
| (node hash) | (none) | registry Merkle nodes use untagged 2-arity Poseidon, by convention |

**KAT inputs**

| field | value |
|---|---|
| `s` | `123456789` |
| `dob` | `7305` |
| `n` | `987654321` |
| `salt` | `424242` |
| `scope` | `1122334455` |
| registry | depth 3; leaf `C` at index 0; empty leaf = `0` |

**KAT outputs (BN254 scalar field, decimal)**

| output | value |
|---|---|
| `C` = Poseidon(0, s, dob, n, salt) | `11961317046022870684612121917755977040778124309654297708450313435006677619971` |
| `pid` = Poseidon(1, s, scope) | `13113349617659562893553735040003403084041236485955215136524577327427403897823` |
| `tag` = Poseidon(3, n) | `20635803422720675195732022269746658780711331026842343184051583585497124793033` |
| `z1` = Poseidon(0, 0) | `14744269619966411208579211824598458697587494354926760081771325075741142829156` |
| `z2` = Poseidon(z1, z1) | `7423237065226347324353380772367382631490014989348495481811164164159255474657` |
| `n00` = Poseidon(C, 0) | `1635497621709885835389108769299234005943059557715155240324459068139120982152` |
| `n10` = Poseidon(n00, z1) | `14379370280644895444814618787803605322921366399996957694461305639794049716096` |
| `root` = Poseidon(n10, z2) | `4205519698481322585977244152006164588667706120548530395567929012107584053966` |



**Negative vector (canonicality).** `pid′ = pid + r = 35001592489498838115800140785260678172589600886371249480222781514003212393440`, where `r` is the BN254 scalar modulus in §8.5. A conforming verifier MUST reject any presentation whose public signals include `pid′` (or any value ≥ `r`) **before** pairing checks; a verifier that reduces instead of rejecting treats `pid′` and `pid` as the same account, which is an aliasing bug the conformance suite must catch.

**Node assertion (proves the TS witness helpers match the KAT):**

```js
// test/assert-kat.mjs
import { buildPoseidon } from "circomlibjs";
import fs from "node:fs";
const kat = JSON.parse(fs.readFileSync("test/kat.json", "utf8"));
const p = await buildPoseidon(); const F = p.F;
const H = (a) => F.toObject(p(a.map(BigInt))).toString();
const i = kat.inputs;
const C = H([0, i.s, i.dob, i.n, i.salt]);
const z1 = H([0, 0]), z2 = H([z1, z1]);
const n00 = H([C, 0]), n10 = H([n00, z1]);
const got = {
  C, pid: H([1, i.s, i.scope]), tag: H([3, i.n]),
  z1, z2, n00, n10, root: H([n10, z2]),
};
for (const k of Object.keys(got)) if (got[k] !== kat.outputs[k]) { console.error("KAT MISMATCH", k); process.exit(1); }
console.log("KAT OK (TS)");
```

**Go assertion (proves the Go verifier's Poseidon matches the same KAT):**

```go
// test/assert_kat.go
package main
import ("encoding/json"; "fmt"; "math/big"; "os"; "github.com/iden3/go-iden3-crypto/poseidon")
func main() {
	raw, _ := os.ReadFile("test/kat.json")
	var kat struct{ Inputs, Outputs map[string]string }
	_ = json.Unmarshal(raw, &kat)
	bi := func(s string) *big.Int { n, _ := new(big.Int).SetString(s, 10); return n }
	h := func(xs ...*big.Int) *big.Int { v, _ := poseidon.Hash(xs); return v }
	in := kat.Inputs
	zero := big.NewInt(0)
	C := h(bi("0"), bi(in["s"]), bi(in["dob"]), bi(in["n"]), bi(in["salt"]))
	z1 := h(zero, zero); z2 := h(z1, z1)
	n00 := h(C, zero); n10 := h(n00, z1)
	got := map[string]*big.Int{
		"C": C, "pid": h(bi("1"), bi(in["s"]), bi(in["scope"])), "tag": h(bi("3"), bi(in["n"])),
		"z1": z1, "z2": z2, "n00": n00, "n10": n10, "root": h(n10, z2),
	}
	for k, v := range got {
		if v.String() != kat.Outputs[k] { fmt.Println("KAT MISMATCH", k); os.Exit(1) }
	}
	fmt.Println("KAT OK (Go)")
}
```

**End-to-end driver:**

```bash
#!/usr/bin/env bash
# test/e2e.sh — full loop; fails nonzero on any mismatch
set -euo pipefail
cd "$(dirname "$0")/.."

node test/assert-kat.mjs                       # TS Poseidon matches KAT (incl. tag + Merkle chain)
( cd test && go run assert_kat.go )            # Go Poseidon matches KAT (same field elements)

node scripts/mock-enrolment.mjs > input.json   # fabricate registry entry + demo registry
npx tsx prover-ts/prove.ts                     # produce proof.json / public.json (self-verifies in TS)
( cd verifier-go && go run main.go )           # Go verifier: expect ACCEPT (and REJECT on the §9 negative vector)

echo "E2E OK"
```

If the two KAT assertions pass, the TypeScript prover and the Go verifier are computing over identical field elements, which is the precondition for the Go side to ever accept a TS-generated proof. If they diverge, the cause is almost always a Poseidon parameter/arity mismatch (§11).

---

## 10. The enrolment registry on BSV (Teranode)

The registry enforces uniqueness and supplies the root for the R4 membership proof. The design stays consistent with Spec §7.6 (overlay/Teranode resolution) and §20.4 (only blinded or one-way data on-chain), and because Tier 1 has no issuer, enrolment is **publicly verifiable**, not attested by a trusted enrolment service:

- **Register.** At enrolment the wallet submits a registration record, the blinded commitment `C`, the uniqueness tag `tag = PRF(DS_TAG, n)`, and the Layer-D enrolment proof, to the registry overlay. **The tag stays off-chain** (Spec §10.7, §15.3): it is deterministic from chip data and therefore personal data, so the multi-party operator set holds it access-controlled and rate-limited, drops it when the registration terminates, and anchors on-chain only salted registry roots and opaque record hashes. Verification of the enrolment proof against the published DSC/CSCA trust root is registry-and-auditor-grade rather than universal: conforming operators reject invalid proofs, but a compromised authorized updater can publish invalid state; public roots do not establish private admission correctness. Never PII; `n` itself never appears anywhere.
- **Enforce uniqueness.** The overlay admits at most **one active registration per `tag`**, first valid registration wins. Because `tag` is deterministic from the passport, re-enrolling with a fresh wallet or fresh `s` collides on the same `tag` and is rejected; this limits active registrations in that domain, not lifetime accounts (§5). Contested registrations (stolen or pre-read passports, Spec §12) are resolved by **accountable eviction**: a Tier-2/3 proofing event over the same document evicts a Tier-1 registration and installs the accountable holder's `C`. Tier 1 alone cannot adjudicate identity theft.
- **Maintain the root.** The overlay maintains the Poseidon Merkle tree over active `C`s (insertions at registration, removals at revocation/eviction) and periodically anchors the current `root` on-chain. Verifiers accept the anchored current root or a recent checkpoint within their staleness policy; a stale-root window trades revocation latency against wallet witness-refresh traffic.
- **Resolve.** An overlay service (BRC-22 topic / BRC-24 lookup) serves: current root + SPV proof of its anchoring, registration records by `tag` (for enrolment-time collision checks), and Merkle paths to wallets. Nothing here trusts a single global indexer.
- **Verify with SPV.** A verifier checks the root's anchoring transaction via Merkle proof into a block (Teranode / overlay supplies it), a cheap, SPV-checkable answer to "is this the real, current registry?"

**Registry correlation surfaces.** A deployment must document the following three surfaces:

- *Enrolment-existence test:* `tag` is deterministically recomputable by anyone holding the passport's chip data, so a party with chip data **and registry query access** can test whether a document has enrolled. As described in §5, the test requires both chip data and registry access: computing `tag` requires having *read the chip* (the `n` derivation includes the SOD hash, Spec §8.4), and testing it requires access to the off-chain, rate-limited registry (Spec §10.7). Nothing testable is on-chain.
- *Registration timing:* the registration transaction's timing and funding are a linkage surface between the holder's wallet and their enrolment; mitigate with batched anchoring windows, randomized submission delay, and third-party transaction broadcast.
- *Path retrieval:* asking the overlay for your Merkle path identifies your leaf; wallets SHOULD fetch paths via anonymous transport, request ranges/frontiers rather than single paths, or maintain the path incrementally from published tree updates.

---

## 11. Pitfalls specific to this PoC

- **Under-constrained circuits are the #1 ZK vulnerability.** Every output must be fully determined by constraints. Run `circomspect`, and `Picus`/`Ecne` for formal under-constrained detection, before trusting any circuit. In this circuit, the `pathIndex` booleanity constraints in `MerkleInclusion` are soundness-critical (an unconstrained index lets a prover fabricate paths), as are the `Num2Bits(32)` guards below.
- **Range-check every comparator input.** `LessEqThan(k)` is sound only for inputs in `[0, 2^k)`. Omit the `Num2Bits(32)` guards on `dob`/`threshold` and a prover can pick a field element that wraps mod `p` to look ≤ `threshold` while encoding an out-of-range value, silently defeating the age check. The guards are required for soundness; size `k` to the real domain (day counts fit well under 2³²).
- **Reject non-canonical public signals.** snarkjs public signals are decimal strings; a Go verifier that parses then silently reduces mod `r` accepts aliased values (`x` and `x + r` verify identically). Check every signal is in `[0, r)` **before** verification (§8.5) and keep the §9 negative vector in CI. The negative vector tests this aliasing failure.
- **Nonce binding is necessary but not sufficient, and MUST be transcript-derived.** Groth16 binds every *public* input to the proof cryptographically, so a proof made for one `nonce` will not verify against another. That is the actual freshness mechanism, and the `nonce * nonce` line only guarantees the compiler keeps the signal. The substantive anti-replay work is verifier-side: issue a **single-use, time-boxed** nonce derived from a transcript that pins `scope`, the verifier's identity key, and the holder's per-RP presentation key (§8.5; Spec §14.4). A bare random nonce prevents replay to the *same* verifier but not relay by a malicious app over its own authenticated session.
- **Proofs are malleable; never index them.** Groth16 proofs are re-randomizable: the same witness yields unlimited distinct valid proof encodings. Any overlay or verifier that uses proof bytes as a dedup key, rate-limit key, or identifier is broken by design (§5). `pid` is the only stable presentation-side identifier, and only within its scope.
- **Check public inputs before accepting a proof.** A valid proof only says "some witness satisfies the circuit." The verifier must still pin `root` (current/checkpoint, anchored, §10), `scope`, `threshold` (computed by the verifier, never taken from the prover), and `nonce`. Trusting the prover's `threshold` lets anyone claim to be 18; trusting the prover's `root` lets anyone claim membership of a registry of one.
- **Scope canonicalization, and who derives it.** `pid` is stable only if both sides derive `scope` identically (same canonical RP identifier, same hash), but stability is the lesser half. The wallet MUST derive `scope` itself from the *authenticated* RP identifier (Spec §14.2) and reject caller-supplied scope values: accepting the verifier's scope string lets colluding RPs share one and defeat cross-scope unlinkability entirely. Key it to the registered identifier, not the RP's current key, so RP key rotation doesn't re-scope pseudonyms.
- **Witness freshness.** Every registry update changes `root` and invalidates cached Merkle paths. Wallets must refresh paths (see §10's retrieval-privacy note) or presentations fail against the verifier's current root, an availability failure rather than a security one.
- **Cross-language serialization.** BN254, decimal-string public signals, and proof-point encoding must match between snarkjs and the Go verifier. The §9 KATs lock the hash layer; add one known proof/vkey/public triple as a fixture to lock the proof layer too.
- **Poseidon parameters must match** across the witness generator (`circomlibjs`), the circuit (`circomlib`), and the Go side (`go-iden3-crypto`). A parameter/arity mismatch fails as a wrong hash, the most common cause of a KAT divergence in §9.
- **Linkable within scope, by design.** `pid` is deliberately constant per scope (that is what enables same-secret account continuity). "Unlinkable" means *across* scopes. If a use case needs unlinkability even within a scope, do not reveal a stable `pid`; reveal only a fresh per-session value and rely on the R4 membership proof alone.

---

## 12. Graduating to production

Production requires authenticated enrolment and the additional presentation, recovery, and integration checks below (Spec §13). Replacing mock enrolment alone is insufficient:

- **Tier 2/3 (issuer-attested):** replace the fabricated registry entry with an issuer-created one: an issuer-side commitment the issuer signs, an issuer signature verified in-circuit, or a ZK-native credential signature (BBS+/PS) so no reusable signature becomes a correlation handle (the "binding problem", Spec §13.3). The registry uniqueness rule is the same; the issuer's accountability is what upgrades eviction disputes (§10).
- **Tier 1:** implement the full F.2 statement: passive authentication and accepted certificate/time policy, supported AA response bound to a fresh operation challenge with its AA key authenticated by the same signed document, canonical tag derivation and v2 commitment binding. Ordinary wallet-supplied CA transcripts are not remote-verifiable evidence; reduced-assurance documents must be marked accordingly. Benchmark these exact circuits on supported documents and devices.
- **Trust-anchor governance:** pin the accepted DSC/CSCA set, curator, algorithms, certificate-time policy, update cadence and trust-root rotation behaviour. ICAO public downloads do not require PKD membership; availability and corpus coverage still need operational assessment (Spec §12).
- **AA coverage (Spec §12):** distinguish supported AA, CA-only and passive-only documents. Supported AA gates the baseline remote freshness and self-service migration claims; local CA may be performed by an accountable reader but is not an independent wallet proof. Reduced-profile registration retains tag deduplication without the combined freshness/uniqueness assurance.
- **Multi-show unlinkability of disclosed attributes:** if you disclose attributes (not just predicates) and need them unlinkable across presentations, move that path to Track B (BBS) or a fresh per-presentation SNARK.

The presentation circuit in §8.1 **must change** before production: bind `holderBinding` in the v2 commitment, authenticate current DID/device state, and verify the hidden device signature over the exact relationship key, policy, nonce and accepted roots. The isolated BRC-103 context belongs in the wallet/transport implementation. Handover is a separate proof of the exact finalized registry transition, not ordinary membership in any new credential. CDD requires Spec C.6's online countersigned package. Allocate new suite/domain identifiers and fixtures; do not silently treat the existing PoC KATs as production conformance.

Required adversarial gates include simulated CA transcripts, stale/removed device keys, leaked common BRC identities, unrelated-credential handover, replacement races and failed CDD retrieval packages (Spec §21.2). The small circuit's estimates exclude these additional operations and cannot establish the full profile's mobile cost.

### 12.1 Quantum-readiness roadmap

Treat the current stack as **interim on the post-quantum axis**:

- **What is weak:** BN254 is a pairing curve whose security rests on (elliptic-curve) discrete-log and pairing hardness, broken by a cryptographically-relevant quantum computer (CRQC). Groth16-on-BN254 and BBS+/BBS# (also pairing-based) are therefore **not** post-quantum. What is comparatively robust: Poseidon and other hashes degrade only mildly under Grover (mitigated by larger output), so hash-based commitments, including the registry tree, carry over.
- **Migration timing.** A proof is less "harvest-now-decrypt-later" sensitive than ciphertext, since verifying a proof today leaks no secret a future CRQC could exploit. What does matter is (a) *forgeability* of proofs and (b) the *binding* of long-lived commitments under a future CRQC, so migration must complete before CRQCs arrive, not after.
- **The path:**
  1. **Keys and control → ML-DSA (FIPS 204):** migrate identity and control keys via DID key rotation as the whitepaper's PQ note already anticipates; ML-DSA is the certified target.
  2. **Proof system → transparent + hash-based:** move the proving system to STARKs (hash-based, transparent, PQ-plausible), which also eliminates the trusted setup (§8.3). Halo2 removes the trusted setup sooner but is still discrete-log-based, so it is a transparency win, not a PQ one.
  3. **Double hash outputs** where a commitment must remain binding across the CRQC horizon.
- **Watch item:** post-quantum SNARKs with succinct proofs and cheap verification are still maturing; track NIST PQC and the lattice/hash-SNARK literature, and keep the proof system pluggable (Spec §13.1) so the curve/scheme can be swapped without touching the identifier and control layers.

---

## 13. References

- Spec §§7, 8, 10, 11, 13, 19, 20: this repo's standards proposal (statement, tiers, ZK toolbox, anchoring, security).
- Circom / snarkjs: `https://docs.circom.io`, `https://github.com/iden3/snarkjs`.
- Pure-Go Circom verifiers: `https://github.com/iden3/go-rapidsnark`, `https://github.com/iden3/go-circom-prover-verifier`.
- gnark: `https://github.com/consensys/gnark`; format bridge `https://github.com/mysteryon88/gnark-to-snarkjs`; Noir→gnark experiment `https://github.com/lambdaclass/noir_backend_using_gnark`.
- rapidsnark: `https://github.com/iden3/rapidsnark`, `https://github.com/iden3/android-rapidsnark`.
- Poseidon in Go: `https://github.com/iden3/go-iden3-crypto`.
- Circuit analysis: `circomspect` (`https://github.com/trailofbits/circomspect`), `Picus`, `Ecne`; Noir ACIR formal verification (`NAVe`).
- BBS: `draft-irtf-cfrg-bbs-signatures`; pseudonyms `draft-irtf-cfrg-bbs-per-verifier-linkability`; `@mattrglobal/bbs-signatures`.
- Certification status: NIST FIPS 203/204/205 (ML-KEM / ML-DSA / SLH-DSA); ETSI TR 119 476 (survey of selective-disclosure & ZKP schemes); the EUDI ARF ZKP topic (deployment expected post-launch, Spec §19.4).

*The named libraries are not FIPS/Common Criteria/eIDAS certified within the snapshot described here. Section 4 explains the separate secure-element and proving-code boundaries. KAT vectors in §9 were computed with circomlibjs; all performance figures in §6 are estimates. Measure on target hardware using §9's driver.*
