# recovery-and-migration Specification

## Purpose

Getting the holder out of trouble without ever surrendering custody: root-secret
backup and restore (Spec §8.6), `s`-migration when the presentation secret is
exposed, and the pid-handover proof that moves an existing RP account from the
old `pid` to the new one (§8.10), plus the successor-DID escape hatch (§7.3).

## s-migration and handover

```mermaid
sequenceDiagram
  autonumber
  participant W as Wallet (control context)
  participant R as Enrolment registry
  participant RP as Relying party
  W->>W: suspect s exposed → generate fresh root + s′ + pending successor control keys (old keys still authorize the DID)
  W->>W: confirm durable backup of the NEW root (quorum attestation, incl. operation-id recovery plan) before any commit
  alt AA supported by the document
    W->>R: Replace under the SAME tag: fresh F.2 proof with supported AA<br/>+ PoP of incumbent credential (G.R2 link) + control authorization
  else AA unsupported (CA-only / passive-only)
    W->>W: self-service path NOT attempted
    W->>R: accountable Tier-2/3 re-proofing path (EvictAndInstall semantics)
  end
  R-->>W: new tier1-registry credential (blind-signed) + transition-receipt (G.R7)<br/>bound to the finalized checkpoint
  W->>W: DID 2-of-2 control-key rotation (incumbent signs successor in), confirmed document = successor keys authoritative
  W->>W: linked tier23-issuer / CDD credentials now STALE → re-issue via G.R2
  W->>RP: pid-handover proof: old s ↔ stored pid · s′ ↔ pid′ · same hidden n (non-sentinel)<br/>· finalized receipt naming exact old+new serials · new cred active + device authorized<br/>· binds scope, old pid, pid′, destination key, receipt epoch, fresh nonce
  RP->>RP: refuse mismatched old account · occupied pid′ · replay - a second identical submission is rejected, never a second move, and a client that lost the reply reads status separately
```

## Requirements

### Requirement: s-migration is recoverable before it commits

The migration sequence SHALL be ordering-safe against handset loss at every
step, and SHALL state which keys authorize the live DID at every transition
(review, round 4 — a registry `Replace` changes the credential, not the
DID): (1) generate the fresh root and `s′`; derive successor control keys
from the new root per the derivation table but treat them as **pending
until installed on-chain** — the **incumbent old-root control keys remain
the sole DID authority** until step (4)'s rotation document confirms; `holderBinding` is
unchanged (same DID — a successor DID is not silently substituted, G.R2);
(2) persist the new root through the declared backup mechanism (M-of-N
quorum and/or offline backup) and obtain a **holder-confirmed
backup-complete** attestation over the generation used; (3) on the **self-service branch** (AA-supported document) submit
`Replace` — a credential rotation, authorized by registry-facing secret
material, NOT a DID operation — while the accountable branch (CA-only /
passive-only, `EvictAndInstall` semantics) skips this step and follows the
re-proofing path of the diagram; recording the operation id **and the
blind-issuance state needed to finish receiving the credential** in a
recovery location named by the NEW backup (operation id + issuance material
are part of what the fresh device must be able to fetch), so a lost reply
after a destroyed phone is recoverable from declared recovery sources only,
not from a local journal; (4) execute a DID **control-key rotation**
(2-of-2 update authorized by the incumbent keys, adding the successor keys)
and treat the successor keys as authoritative only once that document is
confirmed — retained custody of incumbent keys survives until then;
(5) retain the **old** root backup, `s`, credential witnesses, and the
handover receipt **through the full RP handover window** (pending handovers
may still need old `s` witnesses, Spec §8.10); (6) the restore contract
names the authoritative generation per stage — before the rotation document
confirms, the **old** backup controls the DID; after, the new one — and
"old backup retired" MUST NOT precede rotation confirmation AND handover
window completion (§8.6, §8.10, G.R7; did-bsv "Update mechanics").

#### Scenario: Phone destroyed after registry commit, before first reply

- **WHEN** the device is destroyed immediately after the registry accepts
  `Replace`, before the wallet receives any reply, and a fresh device
  restores using **only** the declared recovery sources (new backup + old
  backup)
- **THEN** the new backup supplies root, `s′`, and the recorded operation
  id + blind-issuance material to poll the registry and complete credential
  receipt and transition-receipt finalization; the old backup still
  authorizes the live DID (rotation not yet confirmed), so the restored
  wallet can sign the control-key rotation; an RP handover then completes
  with the old `s` witnesses from the old backup; and after rotation
  confirmation + handover-window completion, re-running the device-update
  control check under the **new** backup alone succeeds.

#### Scenario: Backup unconfirmed blocks the commit

- **WHEN** the holder attempts `Replace` while the new root's backup
  quorum/attestation is incomplete
- **THEN** the wallet refuses the commit (no half-migrated state), keeps the
  old identity fully live, and the flow resumes from the backup step.

#### Scenario: Two successive migrations do not silently strand an RP

- **WHEN** an RP last saw credential A, and before the holder returns the
  registry completes A→B and then B→C (two `Replace`s) — and the wallet
  offers a second `Replace` while some RPs still hold A
- **THEN** the wallet states the limitation BEFORE initiating the second
  replacement (no single finalized receipt names A and C; the A→B handover
  would present an inactive destination credential and the B→C handover
  would not match the RP's stored `pid`), and offers each affected RP
either
  a validated **receipt-chain** continuity proof (A→B followed by B→C,
  consecutive serials, same hidden `n`) verified under the chain rule of the
  pid-handover requirement (serial continuity proven inside the proof, first
  source proven to derive the RP's stored `pid`, last destination active and
  deriving the proposed `pid′`, `n` equal across the chain) where RP policy
  accepts
  chains, or explicit re-verification via the deployment's RP support
  procedure (App. F.6's RP-side recovery path; §10.7 governs uniqueness
  and replacement continuity, not the support flow); tests cover an RP that returned between replacements
  (single-receipt handover), one that did not and accepts chains (chain
  verifies where a naive single-receipt check would fail), and one that
  refuses chains (re-verification only), each naming which device,
  keys, and backup generation remain usable.

### Requirement: Non-custodial backup and restore

The app SHALL support at least one non-custodial recovery mechanism —
M-of-N holder-selected recovery shares and/or a holder-controlled offline
backup — with shares reconstructed ONLY on a holder-controlled device, never at
a coordinator, and MUST ensure no single external party can assume control
(Spec §8.6, P7).

#### Scenario: Restore keeps pids — but authorization is a separate step

- **WHEN** the holder restores from backup on a new phone
- **THEN** derived `s` is identical so the same `pid` is derivable per RP, yet
  the restored device has fresh keys and **no** `device-auth` credential: no
  Phase-1 private presentation succeeds until controller authorization
  (spec 12) and current accumulator witnesses complete; the restore UI says so.

#### Scenario: Restored-but-unauthorized device blocked

- **WHEN** a just-restored device attempts an unlinkable presentation before
  controller authorization
- **THEN** the attempt fails locally with `E_DEVICE_REVOKED`-class guidance
  pointing at device enrolment — it never presents a proof the verifier will
  reject (spec 10, device clause).

#### Scenario: Coordinator blindness

- **WHEN** share custody uses third-party services
- **THEN** no single service holds both the reconstruction endpoint and enough
  shares, and the setup screen states each party's actual power.

### Requirement: Memory disclosure in custody terms

The backup flow MUST state, per the declared §8.11 profile, whether secrets
enter application memory during reconstruction, and MUST NOT describe software
reconstruction as secure-element reconstruction (Spec §8.6, §8.11).

#### Scenario: Honest baseline copy

- **WHEN** restore runs on the baseline profile
- **THEN** the UI says secrets are materialized in app memory during the
  operation and that the device should be trusted during that window.

### Requirement: Controller-authorized recovery and the escape hatch

Recovery involving a distinct controller SHALL install fresh device keys by DID
update; where the controller refuses to cooperate, the app SHALL offer the
escape hatch — deactivation, successor DID creation, credential re-binding
with a new `holderBinding` and authorized registry transition — **executing
only actions the reconciled chain state permits** (did-bsv "Funding-
interruption state machine"): unilateral deactivation is offered and
executed only from a 1-of-2 document-output tip; in `S1` the wallet
reconciles before offering; in `S3` the offered path is the both-signature
funding-output action with the refusal consequence stated, never a
one-signer promise (round 4). Warn per migration kind (Spec §8.6, §7.3,
§10.6, G.2, G.R2): a **DID-only
re-binding preserves `s`**, so each returning RP's `pid`-keyed account is
unchanged and only credential/device refresh is required — no handover;
handover applies when the **pseudonym changes** (`s`-migration to `s′`),
which moves the account under the §8.10 exact-transition receipt; an RP that
demands fresh re-verification despite an unchanged `pid` is applying its own
policy, which the app states explicitly.

#### Scenario: DID-only replacement keeps the RP account

- **WHEN** a holder completes DID-only re-binding (G.R2, `s` preserved),
  re-issues credentials and device authorization, then returns to an RP
  visited before
- **THEN** the derived `pid` is identical, the RP resolves the same account,
  and no handover proof is requested or sent.

#### Scenario: s-migration moves the account only with handover

- **WHEN** the same holder instead performs `s`-migration (new `s′`, new
  `pid′`) and returns to that RP
- **THEN** the stored `pid` no longer matches, and account continuity proceeds
  only through the pid-handover proof with the exact transition receipt.

#### Scenario: Dead controller

- **WHEN** a distinct deployment controller withholds the co-signature for a
  rotation
- **THEN** the app offers the escape hatch (deactivate → successor DID →
  re-binding) with its consequences.

#### Scenario: Escape hatch cancelled at the terminal step

- **WHEN** the holder starts the successor-DID flow and cancels at the
  deactivation confirmation **before any DID transaction has been broadcast**
- **THEN** the terminal state is "rotation pending, old DID active":
  presentations on the existing DID and its device credentials keep working,
  no partial deactivation has occurred, and the screen states what remains
  blocked (further updates) and why; if an update's funding transaction has
  already been **broadcast**, cancellation enters the funding-interruption
  state machine at `S1` — confirmation unknown — so the wallet reconciles the
  spend by chain lookup before promising anything, and only a **confirmed**
  funding lets it state that the tip document output is consumed and
  unilateral deactivation paused (did-bsv, "Funding-interruption state
  machine").

### Requirement: s-migration triggers and gates

`s`-migration SHALL be available (a) by self-service `Replace` requiring current
control authorization **and** a fresh supported-AA F.2 proof — a
wallet-supplied Chip Authentication transcript is insufficient — or (b) through
accountable Tier-2/3 re-proofing for documents without supported AA, producing
the same tag and a transition receipt (G.R7) (Spec §8.10, F.3).

#### Scenario: CA-only document migrates via issuer

- **WHEN** the holder of a CA-only passport needs to rotate an exposed `s`
- **THEN** the app routes them to accountable re-proofing and does not attempt
  the self-service path.

### Requirement: pid-handover proof completeness

When the holder requests account handover at an RP, the app SHALL produce a
proof establishing all of §8.10: (a) old credential carries the `s` deriving
the RP's stored `pid`; (b) new credential carries `s′` deriving `pid′`; (c) both
carry the same hidden non-sentinel `n`; (d) an authenticated finalized registry
transition receipt (G.R7) names the exact old/new serials under an authorized
`Replace`/`EvictAndInstall` transition, bound to the finalized checkpoint —
**or — as a declared v1.8 extension to §8.10's single-receipt base
contract, binding only on verifiers whose published policy opts into
`handoverChains` — an ordered sequence of such receipts** (A→B, B→C, …)
validated as a chain: every transition finalized
and authorized, each receipt's destination serial equal to the next
receipt's source serial, the last destination active and DID-authorized per
§10.3(g), and clause (c)'s hidden-`n` equality proven across ALL credentials
in the chain. Serials stay hidden from the RP throughout — the serial
equality checks above are performed **inside the zero-knowledge proof**, and
what the RP itself verifies is receipt authenticity, the authorized
transition structure, and clause (f)-style bindings stated in pids: the
FIRST source credential is proven to carry the `s` deriving the RP's stored
`pid`, and the LAST destination carries `s′` deriving the proposed `pid′`;
a chain offered to a policy that does not accept chains is refused, leaving
re-verification (Spec §8.10, §10.7);
(e) the new credential is active and its DID and presenting device are
authorized per §10.3(g); (f) binding to RP scope, stored old `pid`, proposed
`pid′`, destination relationship key, receipt epoch, and the RP's fresh
single-use challenge. Tag, `n`, credentials, serials, receipt id, and device key
stay hidden; membership-only or same-tag-without-transition proofs are rejected
(Spec §8.10).

#### Scenario: Unrelated valid credential rejected

- **WHEN** a handover presentation pairs the receipt with a credential whose
  serial is not named by it
- **THEN** the verifier rejects, and the app's pre-flight reproduces the
  failure locally instead of leaking an attempt.

#### Scenario: Identical handover delivered twice moves the account once

- **WHEN** the identical valid handover request (same scope, pids, receipt,
  nonce, challenge) is submitted twice — sequentially and, in a parallel
  variant, concurrently delivered to the RP
- **THEN** exactly one submission effects the durable account transition; the
  other is rejected as `replay` — the account is never double-moved, and a
  stateless verifier that merely parses well-formed messages fails this
  test; a client that lost the first reply learns the outcome through a
  separate status read — a read-only query by the handover's operation id,
  authenticated by the holder's relationship key, that returns the
  transition status and accepts no proof — never by resubmitting the proof
  (Spec §8.10).

#### Scenario: Handover disabled without prerequisites

- **WHEN** the deployment has not pinned the receipt encoding, status/finality
  checks, and conformance vectors (G.R7)
- **THEN** the handover feature stays off and holders are told account continuity
  requires RP recovery policy.

### Requirement: Known recovery gaps surfaced

The app MUST tell the holder, at the decision points, that: an RP ban attaches
to a `pid` and handover cannot force disclosure of an earlier account or ban;
losing the old `s` leaves only each RP's separate recovery policy; a holder
with Tier-2/3 credentials but no registry credential has no account-continuity
`s`-migration; and root/control compromise can still cost them DID deactivation
or DoS (Spec §8.10, §10.7, §20.8).

#### Scenario: Lost old secret path

- **WHEN** the holder cannot present because the old `s` was lost
- **THEN** the app explains per-RP recovery (support code derived from scope,
  never the root DID) instead of offering a broken automated flow.

### Requirement: OPEN — Registry/issuer split and eviction install path

The registry/issuer credential split and the G.2 eviction install path,
including the issuer-signed (`tag`, evidence reference) binding, are open
(G.7) and need review with G.R2. Until they are pinned with vectors, the
wallet MUST mark the accountable `EvictAndInstall` re-proofing path
unavailable for interoperable use (Spec G.2, G.7).

#### Scenario: Eviction path not claimed before the pin

- **WHEN** a build ships before the split and the eviction install path are
  pinned
- **THEN** the capability declaration marks the accountable `EvictAndInstall`
  re-proofing path unavailable for interoperable use.
