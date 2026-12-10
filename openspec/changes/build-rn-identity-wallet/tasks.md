# Tasks: build-rn-identity-wallet

Every task carries: **phase** (P0 = Phase 0 / P1 = Phase 1 flag-gated / P2 =
Phase 2 profile), producing party (wallet / reader-module / protocol-corpus /
services), and the observable exit condition where it differs from the task
text (review finding 2). Optional CDD has its own acceptance decision and
never rides on Phase-1 enablement. Dependency order respects the wire-contract
first rule: contracts land before acceptance cases, acceptance before claims.
Post-quantum key agreement tasks live in change `add-pq-hybrid-key-agreement` (they extend 4.1, 5.2, 5.5 and 6.5, and touch 3.8, 4.3, 4.12 and 5.1).

## M1 — Scaffold

- [ ] 1.1 **P0/wallet** Expo app `apps/mobile` (dev build only; documented no
      Expo Go/simulator), `packages/identity-core` pure-TS package, strict TS,
      lint/test/bench scripts (`app-architecture`)
- [ ] 1.2 **P0/wallet** Platform service interfaces (secure storage, NFC,
      camera, network, monotonic+server time) injected into core
      (`app-architecture`)
- [ ] 1.3 **P0/wallet** Domain-tag/constants module mirroring G.2 registry +
      byte-exact H_tag/framing vectors (`personhood-commitment`)
- [ ] 1.4 **P0/wallet** Error taxonomy incl. exhaustive mapped
      `NfcPassportReaderErrorCode` with type-level completeness test
      (`app-architecture`)
- [ ] 1.5 **P0/wallet** Deep link intake (`haip-vp://` per HAIP §5.1;
      `haip://` only if the ecosystem agreement lands — otherwise excluded;
      universal links, QR) + Maestro harness (`app-architecture`)
- [ ] 1.6 **P0/wallet** Docs + OpenSpec validation: Mermaid 11.x parse every
      diagram — **the parser result, exit code 0 per block, is the
      acceptance criterion** — graph-family headers must use `flowchart`
      (never `flowgraph`); sequence and state diagrams are allowed and
      normative where declared; `;` banned from sequence message AND note
      text) — relative-link check per file;
      `openspec validate --all --strict` (canonical `specs/` AND changes —
      `--changes` alone skips the baseline) on the pinned CLI (observed
      working: `@fission-ai/openspec` 2.2.0; record version used). Strict
      acceptance is precise, matching the CLI's real semantics (measured on
      2.2.0): `openspec validate --all` must report **zero failures** — that
      is the structural gate — and the `--strict` run must report **zero
      errors with every warning matching the pinned allowlist**, currently
      only "Requirement text is very long (>500 characters)" at a baselined
      count re-baselined at 66 (v2.5 run attached; 54→58→59→61→63→65→66 across rounds 6–14), which may only
      decrease; any new warning type, any error, or a count increase fails
      the milestone. Because `--strict` exits 1 **by design** while allowed
      warnings exist (measured: current tree, exit 1, 0 errors), CI gates on
      the **parsed report** — errors == 0, warnings ⊆ allowlist, count ≤
      baseline — never on the raw `--strict` exit code; the non-strict run's
      exit code remains a hard gate. Plus a negative
      demo: deliberately corrupt one canonical requirement and show the
      same job fails, then restore; a disposable-checkout `openspec
      archive` rehearsal; a missing CLI, failed structural validate
      (non-strict exit ≠ 0), failed strict report check, failed negative
      demo, or failed archive blocks the milestone (`project.md` commands;
      `.openspec.yaml` `skip_specs: true`)
- [ ] 1.7 **P1/wallet** Long-requirement diet: move examples and edge cases
      from requirement bodies into scenarios until the strict run reports
      zero long-text warnings (upstream layout guidance), keeping each
      normative sentence's meaning byte-verifiably intact across the move;
      GA releases require the warning count at zero
      (`conformance-and-benchmarks`)

## M2 — Keys, derivation vectors, identity

- [ ] 2.1 **P0/wallet** First-launch **role selection gate** (controller /
      restore / presenter) before any secret generation; root gen/backup for
      controller roles ONLY - new-controller generation, restore path RECOVERS the stored root (never regenerates; `s`/`pid` continuity); `s` + control keys per derivation table incl. exact
      DST `BSV-SCALAR-V1_`; interrupted-pairing storage inspection proving
      presenter flows never hold root or control keys (`key-management`,
      `personhood-commitment`, round 2)
- [ ] 2.2 **P0/wallet** `z_device` seed + `k_RP`/`Q_RP` HMAC derivation with
      vectors (`key-management`)
- [ ] 2.3 **P0/wallet** Device dual keys (secp256k1 + `d`/`D`); storage
      profiles + Settings honesty screen (`key-management`)
- [ ] 2.4 **P0/wallet** Publish versioned derivation table + cross-platform
      vectors (root→`s`, control pubkeys, `pid` per scope, restore-after-
      rotation) consumed by the runner; unresolved G.7 choices marked
      interop-unavailable (`personhood-commitment` finding 9)
- [ ] 2.5 **P0/wallet** did:bsv producer (four tx kinds, §3.5 signing incl.
      full-scriptCode + single-SHA-256 SDK handoff; create idempotence;
      funding→document **child-first signing + durable child retention**;
      direct-update refusal; `S0`–`S3` funding-interruption state machine
      with restart-into-each-state tests and honest per-state deactivation
      claims) + resolver client (§6 walk, §7 statuses, `indeterminate` third
      state, full-client vs resolver-trusted evidence table) — pin companion
      `vectors/` at an immutable revision with per-file SHA-256
      `test/vectors/did-bsv/MANIFEST.json` (unpinned ⇒ suite reports
      not-pinned, not green) (`did-bsv`, round 2)
- [ ] 2.6 **P0/wallet** BLS12-381 JSI engine (H2C, H_tag, scalars) + WASM
      parity tests; BLS device methods restricted to research/test-network
      DIDs until the method §4 amendment lands (`personhood-commitment`,
      `conformance-and-benchmarks`, `did-bsv`)

## M3 — Passport → credential (Tier-1)

- [ ] 3.1 **P0/wallet+reader** Integrate `expo-nfc-passport-reader@14e4966`:
      OCR → `parseMrz`/`findMrz` → `readPassport`; verdict gating per
      semantics table; per-group state classification (advertised/read/
      verified/unavailable/failed) with Android null-helper fix upstream
      (`passport-reading` findings 11–12)
- [ ] 3.2 **P0/wallet** Trust-root policy engine: bundled snapshot, signed
      `.ml` via `verifyMasterList(signed===true)`, version/rollback/expiry
      policy, count sanity; stale-signed-list negative (`passport-reading`
      finding 14)
- [ ] 3.3 **P0/P1/wallet** Split by circuit availability (round 4 M2): **P0**
      SOD-byte determinism across two reads (no `n`); **P1 (circuit-gated)**
      `n` per the circuit bundle; the passport spec's
      `H_n(LP(docNo)‖LP(mrzNormalized)‖LP(SHA-256(sodBytes)))` is a proposal
      until the circuit pin (OPEN, G.7/G.R8), with
      `mrzNormalized` the proposed parsed-field encoding of the passport spec
      (never a platform-rendered string), no raw DG2 added (its issuer-fixed
      digest reaches `n` via the SOD hash), uniqueness claim enabled only
      here
      (`personhood-commitment`)
- [ ] 3.4 **P1/wallet** Birth-date provenance: DG11 full-date preference
      (needs reader 3.11), MRZ-ambiguity `predicate-unavailable` flag, full-
      date positive deferred until reader ships, leap-day/threshold vectors
      on both OSes (round 4 M3)
- [ ] 3.5 **P0/wallet** Capability matrix store (AA-supported/CA-only/
      passive-only) + assurance flags on read (`passport-reading`)
- [ ] 3.6 **P1/reader-module** `PassportEvidenceHandle` extension: raw SOD +
      raw DG bytes + per-group state + session mode + **same-session DG15
      AA key bound through the SOD chain**; supported-field manifest;
      **terminal-state deletion + persisted expiry scrub across restart
      (incl. DG2 portrait)**; synthetic-document cross-platform byte
      equality; mutate→fail; DG15-mismatch negative (findings 5, round 2;
      exit: F.2 proof from either platform passes corpus vector; until then
      attribute-commitment enrolment is declared unavailable)
- [ ] 3.7 **P1/reader-module** Active Authentication extension
      (caller-supplied challenge, `useExtendedMode` >256 B) (`passport-reading`)
- [ ] 3.8 **P0/wallet (plumbing) / P1 (proof)** Registry client per the
      assurance-profile completion matrix: `local-only` / `passive-only` /
      `aa-backed` each with its own last-offline-state, resume path, and
      assurance labels (offline-disabled tests at the same point); stage-1
      offline commitment + evidence, challenge bound to commitment digest,
      fresh AA post-challenge, submit, batch/delay/broadcast hygiene,
      lost-reply recovery (findings 4, round 2) (`enrollment-registry`)
- [ ] 3.9 **P0/P1/wallet** Credential store: **P0** baseline-credential
      ingestion, validation, persistence, and presentation (Phase-0 exit
      depends on this); **P1** full G.2 type/claim index + linked-staleness
      rules (`credentials`)
- [ ] 3.10 **P1/wallet** Witness refresh via batch updates, anonymous
      transport option (`enrollment-registry`)
- [ ] 3.11 **P0/reader-module** Return a nullable, authenticated DG11
      **eight-digit** full birth date with field-provenance (absent vs
      failed vs present), verified against the DG11 hash; until this lands
      the full-date capability is declared unavailable, not silently MRZ-
      substituted (round 4 M3) (`passport-reading`)

## M4 — Presentations

- [ ] 4.1 **P0/wallet** BRC-103/104 over HTTP + WS: **signed pre-handshake
      authRequest** (endpoint/nonce/expiry/purpose bound, verified against
      the resolved did:bsv method; handshake extended to reference the
      authRequest digest), isolated contexts, `identityKey=Q_RP`, RP
      controller cross-check per method §4; RP session key bound to the
      authenticating DID key; full positive HTTP transcript fixture with a
      compatible peer once the extension encoding is pinned (OPEN; not
      interoperable until then) (`presentation-brc103`, round 2, round 16)
- [ ] 4.2 **P0/wallet** Consent engine + sheet (identity, accreditation,
      purpose, retention, known-links incl. visible issuer key), pre-consent
      exchange enumeration, C.5 receipts + anchoring (`consent-and-privacy`)
- [ ] 4.3 **P0/wallet** Mode taxonomy (required/optional/unsupported) +
      linkable presentations: SD-JWT VC, mdoc, BRC-52 keyring (`credentials`,
      `zk-presentations` finding 8)
- [ ] 4.4 **P0/wallet** OID4VP under HAIP (`response_type=vp_token` only - combined `vp_token id_token` is outside HAIP 1.0 and refused): pinned-mode artefact shipped
      + **v1.1 baseline redirect exchange (HAIP §5.1: `request_uri` signed
      request, encrypted `direct_post.jwt`, `haip-vp://`)** with the **two
      P0 transcripts (SD-JWT VC + KB-JWT, mdoc) validated by an independent
      peer, private extension compiled out of the P0 build**; wallet-side
      access-cert verification; response binding; DCQL matcher; EU
      registered-party scope mapping with certificate-renewal,
      same-anchor-distinct-party, and ambiguity tests (finding 15, rounds
      2–3) (`presentation-oid4vp`, `personhood-commitment`)
- [ ] 4.5 **P1/wallet** Composed §10.3 prover incl. role-specific joins
      (registry/issuer hidden `s`+`holderBinding`; device `holderBinding`+
      `d`-possession) + verifier policy engine + mandatory positive fixture
      and independently varied negatives, **BBS private-extension transcript
      + `Q_RP` possession validated against an extension-capable peer only
      once this prover exists** (findings 7, round 3) (`zk-presentations`,
      `presentation-oid4vp`)
- [ ] 4.6 **P1/wallet** Device-allowlist membership + freshness UX;
      revocation tested against linkable AND Phase-1 verifiers at/before/after
      the boundary (`zk-presentations`, `device-management` finding 10)
- [ ] 4.7 **P1/wallet** `Q_RP` proof-of-possession envelope integrated with
      the private extension + wrong-key peer negative (moves off P0 — the
      valid-payload/wrong-key **peer** fixture needs the envelope, which
      ships with the P1 private path; a P0 standalone signing-unit MAY land
      earlier) (round 4 M2) (`presentation-oid4vp`)
- [ ] 4.8 **P0/wallet** WebAuthn dual-stack pseudonyms (`presentation-oid4vp`)
- [ ] 4.9 **P1/wallet+services** Re-issuance flow (baseline PID → BBS via
      issuer-as-RP, G.R2) incl. first-time-holder unlinked path +
      prerequisite-unmet refusal + mid-issuance restart (finding 15)
      (`presentation-oid4vp`, `credentials`) — **P1, not P0**
- [ ] 4.10 **P0/wallet** Withdrawal delivery state machine + idempotent
      retry + honest history (finding 16) (`consent-and-privacy`)
- [ ] 4.11 **P1/wallet** `bbs-verbatim` labelling discipline (research-only,
      never offered as unlinkable) (`zk-presentations`)
- [ ] 4.12 **P1/wallet+verifier** BRC-103-over-NFC proximity transport:
      framing, peer roles, cached offline RP-identity trust with fresh/expired
      outcomes; two-device network-disabled E2E; capability declared only when
      landed, and not interoperable until the handshake-binding encoding is
      pinned (finding 18) (`presentation-brc103`)

- [ ] 4.13 **P0/wallet** Crash-consistent disclosure history: persist
      approved intent (request id + byte digest) pre-send,
      `outcome-unknown` state, restart without consumed-nonce replay
      (`consent-and-privacy`, round 2)
- [ ] 4.14 **P0/services+wallet** Independent EU issuer stood up for the
      OpenID4VCI baseline issuance E2E (first-time holder, real issuance
      before first presentation; BBS linking deferred to the P1 re-issue
      path); issuance capability never credited from fixture-seeded storage
      (`presentation-oid4vp`, round 4)

## M5 — Lifecycle

- [ ] 5.1 **P0/P1/wallet** Device provisioning/revocation, split (round 4
      M2): **P0 linkable device** terminal state + claims defined with the
      BLS method and private updater **absent** (provisioning, revocation
      flows, compromise playbook, role-inventory all work linkable-only);
      **P1 profile-gated** dual-method (secp+BLS) publish and `device-auth`
      updater, tested only on a profile that admits BLS (`device-management`,
      `did-bsv`)
- [ ] 5.2 **P0/wallet** M-of-N backup/restore + memory-disclosure copy +
      restored-but-unauthorized blocking (finding 10)
      (`recovery-and-migration`)
- [ ] 5.3 **P1/wallet** `s`-migration (self-service AA gate + accountable
      fallback) + transition receipt custody (`recovery-and-migration`)
- [ ] 5.4 **P1/wallet** pid-handover proof builder + pre-flight verifier +
      concurrent double-submit → one transition, second rejected as replay
      (`recovery-and-migration`)
- [ ] 5.5 **P2/wallet+services** CDD profile: freeze-body→sign→digest order,
      canonical-byte fixtures, wallet relay limits (≤1 share), grant VC
      signing, **digest-bound holder presentation delivered to the company**
      + countersigned-receipt delivery + company re-hash, exchanged-holder-
      proof rejection test (package + receipt fixed, only the proof swapped),
      status surfaces (findings 17, rounds 2–3) (`cdd-custody`) — own
      acceptance decision; not implied by Phase-1
- [ ] 5.6 **P1/wallet** Account-continuity split tests: DID-only re-binding
      (`s` preserved) reaches the same `pid`/account at a returning RP after
      credential + device refresh with no handover sent; `s`-migration to a
      new `pid′` moves the account only via the exact-transition handover
      receipt (`recovery-and-migration`, round 2)

## M6 — Gates (each: phase + producing party + required evidence + failure
condition; published as one release matrix — round 2)

- [ ] 6.1 **P1+/QA+protocol Gate** Corpus provenance recorded per profile
      (owner, revision, independent expectations, Go companion, EUDI
      reference); pass/fail/missing/skipped/unsupported tallied separately
      (finding 3) (`conformance-and-benchmarks`)
- [ ] 6.2 **P0+/QA Gate** Full-transcript privacy pooling incl. failures +
      declined QR capture; BRC-103 transcripts not interoperable until the
      handshake-binding encoding is pinned (`conformance-and-benchmarks`,
      `presentation-brc103`)
- [ ] 6.3 **P0+/QA+reader Gate** NFC device-farm suite — at P0: supported-
      mode + attempted-policy recording (per-session attempt history and
      negotiated results join with reader task 3.6; builds pre-3.6 publish
      `mode: not-reported` rows, not gaps), BAC errors, TAG_LOST,
      group-interruption states, master-list v0-body/v3-CMS/refused-v2→
      expiry matrix, SOD determinism; at P1 the same suite asserts
      per-session attempted history and negotiated fields end-to-end
      (`conformance-and-benchmarks`)
- [ ] 6.4 **P0-measure/P1-claim/wallet+QA Gate** Phase-scoped benchmark
      corpus on named devices + claim-label CI check (P0 row must pass
      without SNARK/handover numbers) (`conformance-and-benchmarks`)
- [ ] 6.5 **P0/P1/P2-partitioned/QA Gate** E2E acceptance per phase (P0:
      baseline ingestion+presentation with P1/P2 absent; P1: private age
      predicates incl. century edges, device-with-`s` removal per verifier
      class; P2: CDD provisioning) (`conformance-and-benchmarks`)
- [ ] 6.6 **P1+/release-eng Gate** Release-job adversarial exercises: mock
      verifier, absent audit, suite newer than audit — all must refuse
      Phase-1 enablement (finding 2) (`app-architecture`,
      `conformance-and-benchmarks`)
- [ ] 6.7 **P0+/wallet+protocol Gate** `did:bsv` companion vectors pinned
      (revision + SHA-256 manifest) and green + §7 error-path coverage +
      metadata-without-evidence ⇒ `indeterminate` case
      (`did-bsv`, round 2)
- [ ] 6.8 **P0/release-eng Gate** Release matrix published: one table,
      every gate × phase × party × evidence × failure condition; CI asserts
      no release cuts without its row (`tasks.md` header contract, round 2)
