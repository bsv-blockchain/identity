# key-management Specification

## Purpose

Everything that signs or unlocks on the device: the recovery root secret, the
DID control keys, the presentation secret `s`, per-RP relationship contexts
(`z_device` → `k_RP`/`Q_RP`, Spec §8.2), and each device's dual key pair
(secp256k1 for BRC-100 identity signing + BLS12-381 `d`/`D` for hidden device
authorization). Implements Spec §8 (all), B.2 key entries, §8.11 custody
profiles, and the §8.8 authenticator rules.

## Key hierarchy

```mermaid
flowchart TD
  ROOT["Recovery root secret r_root<br/>(256-bit, generated once, backed up M-of-N)<br/>NEVER sent to routine presenting devices (§8.3)"]
  S["s — presentation secret<br/>BLS12-381 scalar via dedicated domain (§8.4)"]
  CTRL["DID control keys (secp256k1, subject + controller)<br/>sign DID txs; update 2-of-2 (B.3); deactivate 1-of-2 ONLY from the current unspent document tip, else 2-of-2 first (did-bsv tip rule)"]
  Z["z_device — 256-bit random seed per device (§8.2)"]
  KRP["k_RP / Q_RP per relying party<br/>HMAC-SHA-256(z_device, LP('bsv-rp-auth-v1')‖LP(scope_RP)‖uint32be(counter))"]
  D["d — device auth secret (BLS scalar, fresh random ON the device, G.3)"]
  Dd["D = d·g1 — listed in DID Document (B.2)"]
  SE["Device secp256k1 key — BRC-100 identity signing, listed in DID Document; BRC-103 handshake identityKey is per-RP Q_RP, never listed"]
  ROOT -- "domain-separated derive (§8.3)" --> S
  ROOT -- "domain-separated derive" --> CTRL
  Z -- "per-RP HMAC, first in-range int" --> KRP
  D -- "public" --> Dd
  D -. "witness of every ZK presentation (§8.7, §10.3g)" .- KRP
```

## Requirements

### Requirement: First-launch role selection precedes secret generation

First launch SHALL begin with an explicit role choice — **create new
identity (controller)**, **restore from recovery root**, or **pair as
presenting device** — and no role-scoped secret may exist before that
choice. Only the controller roles generate a recovery root and DID control
key pairs; a presenting pairing MUST NOT generate (or receive) the root or
any DID control private key, producing its own `z_device`, secp256k1 key,
and `d`/`D` after pairing (Spec §8.3, §8.6–8.8; review, round 2).

#### Scenario: Pairing never writes controller secrets, even interrupted

- **WHEN** the holder chooses pairing, the flow is interrupted at each
  intermediate step, and the device restarts after each interruption
- **THEN** storage inspection shows the root and both DID control keys were
  never present at any point, only post-pairing device secrets exist, and the
  flow resumes or unwinds to a named terminal state (spec 12 lifecycle).

### Requirement: Root secret generation and custody

The app SHALL generate a 256-bit recovery root during **NEW controller-role**
provisioning on a device with no prior identity — a RESTORE of an existing
controller (§8.10, `recovery-and-migration`) does NOT generate: it recovers
the stored root and therefore the identical `s` and every RP's `pid`;
during NEW controller-role provisioning
(`getRandomValues` or platform CSPRNG) — never on the restore path —, store it encrypted under
the declared custody profile, and MUST NOT derive device seeds `z_device` or
device secrets `d` from it (independence, Spec §8.3, G.3).

#### Scenario: Device seed independence

- **WHEN** a second device is provisioned with `s`
- **THEN** its `z_device` and `d` are freshly generated on that device and
  cannot be reconstructed from `s` or the first device's secrets.

#### Scenario: Controller-role first-launch key inventory

- **WHEN** first launch completes as *create new identity* on a fresh install
- **THEN** the on-device inventory is exactly {recovery root, derived `s`,
  subject+controller DID key pairs, this device's `z_device`, secp256k1 key,
  `d`/`D`} — asserted by a post-restart inspection test — and the backup
  prompt gates DID issuance (did-bsv spec: method §9 has no key recovery).

#### Scenario: Role inventories stay distinct

- **WHEN** any key-management flow ends on a presenting (non-controller)
  device
- **THEN** an inventory test proves the device holds no recovery root and no
  DID control private key, and control-role operations are unavailable in that
  session (spec 12 pairing rules).

### Requirement: Domain-separated derivations from the root

`s` and the DID control keys SHALL be derived from `r_root` under distinct,
tagged domains; `s` MUST be produced as an element of `[1, r)` by the pinned
G.1/G.3 procedure (determinism is the conformance
property; NO statistical-uniformity claim survives the arithmetic and none
is made: `s` is a deterministic map of a 2²⁵⁶-element root space onto
M = r−1 ≥ 2²⁵⁴ scalars, and even the most balanced such map has total
variation distance t(M−t)/(NM) from uniform, where t = 2²⁵⁶ mod M — about
**0.075**, not negligible (an earlier draft's "2⁻¹³⁰" misapplied the
wide-SAMPLING bound to this deterministic derivation and is corrected).
Security does not need uniformity here: it needs secrecy and unpredictability
of `s` before disclosure (root high-entropy + hash modeling), and `pid`
stability needs determinism — both hold unconditionally)
(`expand_message_xmd`/SHA-256 under the exact fixed DST `BSV-SCALAR-V1_`
into a 48-byte output, **reduced mod r, zero rejected by deterministic
re-expansion with an appended counter byte** — the protocol-pinned G.3
procedure, which the whitepaper governs; the tiny reduction bias inherent in
G.3 is accepted knowingly (the map from the 256-bit root space is
deterministic, not an independent uniform draw, so no uniformity claim is
made or needed for `pid` stability) and must NOT be "fixed" locally into a
different sampler — that would fork the protocol).

#### Scenario: s reproduction across wallets

- **WHEN** two wallets restore from the same root backup and derive `s`
- **THEN** both get byte-identical 32-byte big-endian scalars and therefore
  identical `pid`s for the same scope.

### Requirement: Per-RP relationship context (§8.2)

For each relying-party scope the wallet SHALL derive `k_RP` as
`HMAC-SHA-256(key = z_device, LP("bsv-rp-auth-v1") || LP(scope_RP) || uint32be(counter))`
starting at `counter = 0`, taking the first big-endian integer in
`[1, n_secp256k1 − 1]` (incrementing counter if out of range), with `LP(x)` =
4-byte big-endian length + bytes, and `Q_RP = k_RP·G`. The isolated BRC-100
context's `identityKey` MUST be `Q_RP` and MUST NOT release the parent key, the
seed, root-linked certificates, or linkage proofs in messages, certificate
requests, HTTP headers, or errors.

#### Scenario: Colluding RPs at distinct scopes see distinct identityKeys

- **WHEN** two RPs at **distinct scopes** (no sector declaration) complete
  BRC-103 handshakes with the same wallet
- **THEN** their `identityKey` values differ, neither is derivable from the
  other, and pooled transcripts expose no common parent key — and the
  approved-sector case is the mirror image (same scope ⇒ SAME `Q_RP`, spec 8
  "Approved sector sharing"), sharing the sector/non-sector fixtures across
  both suites so the two specs can never disagree again (round 4).

#### Scenario: Seed never leaves

- **WHEN** any BRC-42/43 or BRC-103 API call is served from a relationship context
- **THEN** the response contains no data from which `z_device`, the root, or
  another context's `k_RP` can be derived.

### Requirement: Dual device keys

Each device SHALL hold a secp256k1 key (the BRC-100 identity-signing key;
BRC-103 handshake identity is the per-RP `Q_RP` domain, not this key) and a BLS12-381
device-authorization pair `d`/`D = d·g1`; `d` MUST be sampled fresh on the
device from entropy uniform in `[1, r)` and MUST NOT be derived from the root or
`s` (G.3). `d` is a witness of every ZK presentation and MUST be treated as
present-in-memory during proving (declare per §8.11).

#### Scenario: P-256 cannot substitute

- **WHEN** the device offers a passkey/Secure Enclave P-256 key
- **THEN** the app still generates its own secp256k1 and BLS12-381 device keys
  and never presents the P-256 key as either (Spec §8.8, B.2).

### Requirement: BRC-42/43 for chain and application operations

DID transaction keys and BRC-103 application keys within a wallet key context
SHALL follow BRC-42/43 with declared security levels and protocol IDs; chain
signatures are DER-encoded ECDSA over secp256k1 (§8.1). BRC-42 child keys MUST
NOT be relied on to hide a common master from counterparties — routine
presentations rely on the §8.2 isolated context instead.

#### Scenario: Session context master

- **WHEN** a BRC-103 session is established for scope `X`
- **THEN** all BRC-42 derivations for that session hang off `k_RP` as context
  master, never off the root or a control key.

### Requirement: Secure storage and unlock

Private material (`r_root`, control keys, `s`, `z_device`, `d`, `k_RP`) SHALL be
encrypted at rest using OS/hardware protection (`kSecAttrAccessibleWhenPasscodeSetThisDeviceOnly`
on iOS; hardware-backed Keystore master key on Android), unwrapped only after
local user verification (device biometric or strong PIN), and wiped from
application memory after use batches complete where the platform allows.

#### Scenario: Locked storage

- **WHEN** the OS keystore is unavailable (passcode removed / keystore reset)
- **THEN** the app enters `E_STORAGE_LOCKED`, performs no signature or proof,
  and directs the holder to recovery (spec 13).

#### Scenario: Malware-era honesty

- **WHEN** the Settings custody screen is opened
- **THEN** it states that secrets materialize in app memory during authorized
  use and that malware active during use can extract them (Spec §8.11), with no
  "hardware-isolated keys" claim.

### Requirement: Authenticator gating is optional and honestly scoped

The wallet MAY require FIDO2/WebAuthn user verification before unlocking
presentation secrets or approving control operations, but MUST describe this as
local access gating only, and MUST NOT advertise AAL3/EUDI certification from a
passkey alone (Spec §8.8).

#### Scenario: Passkey gate enabled

- **WHEN** the holder enables passkey gating
- **THEN** proving still executes in the app's crypto module on unwrapped
  secrets, and the capability declaration is unchanged.

### Requirement: Control authority separated from presentation

Control/recovery operations (DID signing, device enrolment approval, `s`-migration,
de-registration) SHALL require a distinct authorization gesture from routine
presentation approval, and possession of `s` alone MUST NOT authorize a new
presentation, device enrolment, registry replacement, or handover (Spec §8.9, §8.10).

#### Scenario: Stolen s cannot enrol a device

- **WHEN** an attacker holding only an exported `s` attempts device enrolment
- **THEN** the flow halts demanding control-context authorization, which the
  attacker lacks.

### Requirement: No threshold-proving claims

Until a concrete malicious-secure threshold protocol ships with an audit, the
app MUST NOT claim threshold backup provides threshold proving or eliminates
secret exposure (Spec §8.10, §8.11).

#### Scenario: Marketing copy review

- **WHEN** any UI string or share sheet mentions recovery
- **THEN** it names exactly the mechanism(s) this deployment enables —
  M-of-N secret shares when active, the offline backup when enabled in place
  of or beside them — never both when only one is, and never "MPC/threshold
  proving".
