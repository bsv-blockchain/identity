# device-management Specification

## Purpose

Multi-device lifecycle: provisioning a new presenting device (transfer `s` +
credential witnesses, never the root), controller-authorized registration of
each device's dual keys in the DID Document, device-credential issuance, and
revocation with honest freshness semantics (Spec §8.9, §8.10, §10.6, B.2/B.4).

## Provisioning and revocation

```mermaid
sequenceDiagram
  autonumber
  participant Ctl as Control context (holder-authorized)
  participant New as New device
  participant DID as did:bsv (2-of-2 update)
  participant UP as DID-state updater
  Ctl->>New: authenticated, encrypted channel (holder approves pairing)
  Note over Ctl,New: transfers: s + credential witnesses ONLY<br/>never recovery root, never DID control keys (§8.9)
  New->>New: generate own z_device, secp256k1 key, d/D (fresh randomness)
  New->>Ctl: device public keys (secp256k1, D)
  Ctl->>DID: update adding the device's two verificationMethod entries
  DID->>UP: (every update) DELETE this DID's device serials, re-issue for current version
  UP->>New: device-auth credential, blind over d, holderBinding set by UP<br/>only after DID update lists D + PoK that d = log_g D
  Note over New: now a valid presenting device
  Ctl->>DID: later revocation: update removing the entries
  DID->>UP: serials deleted · excluded device's next presentation fails within the freshness window
  Note over New: still holds s → correlates its past pids AND can derive<br/>fresh pids at scopes it never visited (§8.9). Full separation<br/>needs s-migration (spec 13) — warn the holder
```

## Requirements

### Requirement: Provisioning channel contents

Device provisioning SHALL transfer only `s` and the necessary credential
witnesses over an authenticated, encrypted channel explicitly approved in the
holder's control context, and MUST NOT distribute the recovery root or any DID
control private key (Spec §8.9).

#### Scenario: New phone setup

- **WHEN** the holder pairs a second phone by QR + session passphrase
- **THEN** the new device ends with `s`, witnesses, its own `z_device`,
  secp256k1 key, and `d`/`D`, and its keychain holds no root or control key.

### Requirement: No self-authorization

A presenting device SHALL NOT authorize itself or another device: the
controller authorizes each new device key in the DID Document, and the
DID-state updater issues the `device-auth` credential only after that
authorization, setting `holderBinding` itself (G.R6).

#### Scenario: Stolen identity credential cannot buy a device credential

- **WHEN** an attacker with exported credential witnesses requests a
  `device-auth` credential
- **THEN** issuance fails for lack of a controller-authorized DID update listing
  their `D`.

### Requirement: Lifecycle entry and exit states

Each of the three lifecycle operations — creating a controller context,
pairing a presenting device, restoring a controller — SHALL have a named
entry state, a named terminal state, and an explicit "authorized to present
privately" predicate; intermediate states MUST be recoverable after restart,
and the key inventory present after restart MUST match the terminal state
(Spec §8.3, §8.6–8.10). Cancelling a controller update (successor-DID flow)
MUST leave the previous controller usable for authorization **only while no
retained signed child update later confirms** — while nothing new is
provable the prior controller keeps authorizing, and if a retained child
confirms after the cancel, reconciled chain state governs and the wallet
MUST update its promise accordingly rather than standing on the
cancel-time message.

#### Scenario: Restart inventory audit per flow

- **WHEN** each lifecycle flow is interrupted at every intermediate state and
  the device restarts
- **THEN** the persisted key inventory equals exactly the set declared for
  that state (root absent where §8.9 forbids it; presenter phone ends with
  neither root nor control key), and the state resumes deterministically.

#### Scenario: Restored device presents nothing private before authorization

- **WHEN** a controller is restored on a fresh handset and a Phase-1 RP
  requests a private presentation before controller authorization and device
  enrollment complete
- **THEN** the same `pid` derives correctly, all device keys are fresh, and no
  private presentation succeeds until authorization is recorded (spec 13).

#### Scenario: Cancelled successor-DID flow states reconciled truth

- **WHEN** the holder cancels a mid-flight controller-update wizard at each
  of `S0`–`S3`, restarts, and (in `S2`) the retained child later confirms
- **THEN** the post-cancel message is generated from the **reconciled chain
  state**, not from the cancel moment: pre-funding cancel states the prior
  controller fully authorizes; `S1` states "pending reconciliation" until
  the spend resolves; `S2` cancel retains the signed child, and if it later
  confirms, the UI updates to "successor keys now govern — prior controller
  no longer authorizes" rather than repeating its earlier promise; `S3`
  states the both-signature requirement; and key disposal is conservative —
  successor keys are discarded only while no durably persisted, fully signed
  transaction references them, surviving read-only until chain
  reconciliation settles the referencing output.

### Requirement: Revocation freshness honesty

The app SHALL implement revocation per the verifier's stated freshness window
and MUST state in the revocation UI that a removed device retains `s` and
can still correlate its own past pseudonyms **and derive fresh pseudonyms at
RP scopes it has never visited**; complete separation requires `s`-migration
(Spec §8.9, §8.10).

#### Scenario: Removed device warned per verifier class

- **WHEN** the holder revokes a device
- **THEN** the confirmation is driven by the same verifier-class rule as the
  boundary test — "at RPs that enforce current device authorization,
  authentication stops when their freshness window lapses; linkable RPs that
  do not check the device proof may keep authenticating until their own
  policy re-checks" — and names that correlation-by-retained-`s` (past and
  newly derived pseudonyms, including at never-visited scopes) persists
  until `s`-migration. The UI test asserts **both** class statements appear
  and no unconditional "authentication stops within the freshness window"
  string remains anywhere in the removal or playbook flows.

#### Scenario: Removal tested across the freshness boundary and verifier class

- **WHEN** an automated test removes a device and presents at window−ε, exactly
  at the window, and window+ε against (a) a linkable verifier that accepts
  presentations without the private device proof and (b) a Phase-1 verifier
  requiring it
- **THEN** the linkable verifier keeps authenticating until its own cache
  policy forces a re-check, the Phase-1 verifier rejects at the boundary, and
  the release record states per class when authentication actually stops —
  the wallet MUST NOT promise the Phase-1 stop time to linkable-only RPs.

### Requirement: DID update coupling

In builds that issue `device-auth` credentials (updater present, P1),
**every** DID Document update invalidates the DID's device serials per the
canonical B.4 rule, and the wallet refreshes credentials for the devices the
new version authorizes before further presentations. In linkable P0 builds
no `device-auth` credentials exist at all (task 5.1 assigns the updater to
P1), so device-list updates — provisioning and revocation, the ordinary P0
flows — are pure DID-document method operations that complete with nothing
to re-issue; what a P0 control-key change WOULD strand is presentation
authority itself, so the wallet MUST block presentations after a control-key
change instead of proceeding stale, and MUST refuse the
ordinary rotation before it strands the holder (`E_ROTATION_LOCKED` until
the updater ships); emergency rotation of a compromised key is attempted
immediately and MAY NOT be refused by wallet policy, but it still executes
only once the method-required subject+controller signatures are collected —
if the second signer is unreachable the wallet performs the strongest
signature-complete action available (device revocation, then deactivation),
never a signature-incomplete update, and never presents on the compromised
key (Spec §10.6, B.4; `did-bsv` dual-signature rule).

#### Scenario: Rotation then present (updater present)

- **WHEN** the holder rotates a control key on a build with the private
  updater and immediately requests a presentation
- **THEN** the wallet pauses proving until its `device-auth` credential is
  re-issued under the new document version.

#### Scenario: P0 rotation guard

- **WHEN** a P0 linkable build without the updater is asked to rotate a
  control key after issuance, and separately when the key is compromised
- **THEN** the ordinary rotation is refused with `E_ROTATION_LOCKED` naming
  the P1 updater as its completion path, while the emergency rotation is
  executed at once when both method-required signatures are obtainable —
  marking device credentials stale pending refresh — and when the second
  signer is unreachable, the wallet takes the strongest fallback **that is
  signature-complete in the CURRENT state**: where a single-signer-capable
  action exists it performs it, and in a 2-of-2 state where neither a device
  update nor deactivation can complete on one signature, it presents nothing
  on the compromised key, freezes new issuance under the DID, and queues the
  two-signer remedy — never promising an on-chain action it cannot sign

#### Scenario: Device add and remove keep working at P0

- **WHEN** a P0 linkable build provisions a new device and later revokes one
- **THEN** both flows complete as ordinary DID updates — in a linkable P0
  build there are no device-auth serials to invalidate, so nothing else
  changes beyond device-authorization re-resolution at verifiers — no
  presentation is blocked and `E_ROTATION_LOCKED` never fires, because no
  control key changed

### Requirement: Designated proving device mode

The deployment MAY support a mode where client devices request presentations
from a designated proving device that never shares `s` with clients; the proving
device MUST check each requesting client's current authorization, and the
transfer boundaries shown to the holder MUST match the declared custody profile
(Spec §8.9, §8.11).

#### Scenario: Watch presents via phone

- **WHEN** a client device requests a presentation from the proving phone
- **THEN** the proving phone verifies the client's authorization state, builds
  the proof itself, and only the proof + `pid` travel back.

### Requirement: Compromise playbook

The app SHALL ship a guided "device lost/compromised" flow: remove the device
from the DID Document (control authorization), confirm the device's
authorization is gone from the deployed authorization source — the
`device-auth` serial on the allowlist where credentials exist, and the DID
document's device method entry in linkable P0 builds that issue no serial —
and explain what the thief can and cannot still do — cannot authorize
anything at verifiers that resolve authorization fresh (the device's method
entry and, in updater builds, its serial are gone), though linkable RPs that
cache device proofs may keep accepting until their own re-check policy
fires, exactly as the freshness-window rule above states; `s`-correlation of
past pids and of fresh pids at never-visited RPs remains possible
(Spec §8.10).

#### Scenario: Post-theft checklist

- **WHEN** the holder completes the playbook
- **THEN** the screen lists the removed device, the per-class stop behaviour
  (device-enforcing RPs at their freshness boundary; linkable RPs per their
  own re-check policy), and offers `s`-migration as the follow-up option —
  the same strings covered by the removal-UI class test.
