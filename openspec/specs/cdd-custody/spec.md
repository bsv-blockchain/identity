# cdd-custody Specification

## Purpose

Optional profile (Spec §10.10, C.6): an AML-obliged company onboards the holder
without holding their identity record — the record lives at an accredited CDD
custodian, and the company holds a pseudonym, a per-relationship anchor, and a
countersigned retrieval package. This spec covers the **wallet's** part: the
CDD attestation, per-relationship grant keys, grant signing, consent, and
status visibility.

## Onboarding (wallet view, §10.10 Phase 2)

```mermaid
sequenceDiagram
  autonumber
  participant CO as Company (RP)
  participant W as Wallet
  participant CU as CDD custodian (accredited Tier-2/3)
  participant ES as Escrow
  CO->>W: authenticated identity + company encryption key + fresh challenge
  W->>W: generate per-relationship grant key (never reused across companies)
  W->>CU: prove possession of cdd-attestation + current device authorization<br/>bound to company scope + grant key + challenge
  CU->>CU: check credential, holder enrolment binding, R_version refer to same record
  CU->>W: fresh locator ref_RP, anchor_RP, sealed resolution payload,<br/>+ share wrapped for the COMPANY (custodian & escrow<br/>copies stay server-side — wallet holds ≤1 share)
  W->>CO: signed grant package (C.6 VC bytes + packageDigest) + the holder presentation bound to that final digest (s-proof under company scope + cdd-attestation membership)
  W->>CO: C.5 holder-approval receipt for approval #2, finalized ONLY on confirmed delivery (company acceptance ack), bound to packageDigest (follow-up leg)
  W->>CU: identical signed package bytes for countersignature
  CU->>ES: package + recovery path check · escrow acknowledgement
  CU->>CO: provisioning receipt countersigned by custodian AND escrow<br/>(binds packageDigest, pid, scope, recipient-key fingerprint,<br/>grant key, enrolment-check result, version, validity, challenge, status entry)
  CO->>CO: hash the received C.6 VC bytes alone (the digest field itself excluded) - require equality with the receipt packageDigest · verify the grant signature under the<br/>receipt-bound grant key · verify the holder presentation under<br/>that same digest · decrypt and validate the company-wrapped<br/>share · verify both countersignatures, scope,<br/>recipient-key binding, challenge, freshness, and retain the<br/>holder-approval receipt —<br/>a predicate proof alone is NOT sufficient
  CO->>CO: retain the holder-approval receipt per AML record-keeping
  Note over W,CU: the custodian now knows the company relationship —<br/>this profile makes NO custodian-unobservability claim
```

## Requirements

### Requirement: CDD attestation as a first-class credential

The wallet SHALL store `cdd-attestation` credentials (G.2) issued by an
accredited CDD custodian over the holder's existing `s`, `holderBinding` and,
where present, `n` via issuance-linking, carrying proofing tier, jurisdiction,
screening status, and schema version — and MUST treat a generic valid
credential **without** a provisioning receipt as insufficient for onboarding
(Spec §10.10, C.6).

#### Scenario: Custodian ≠ qTSP conflation

- **WHEN** a custodian presents only qTSP status
- **THEN** the wallet's trust UI applies the distinct **CDD custodian**
  accreditation class and refuses to imply AML-record authority from qTSP alone.

### Requirement: Per-relationship key discipline

For each company relationship the wallet SHALL generate an independent grant
key and independent status handle; the stable enrolment-verification key is
used only inside the holder-custodian session and MUST NOT appear in any
company-visible grant or verification chain; grant keys and handles are never
reused across companies (Spec §10.10, C.6).

#### Scenario: Two companies compare notes

- **WHEN** two companies pool everything the holder disclosed to each
- **THEN** no shared holder handle (key, locator, digest, global record id)
  appears in both packages.

### Requirement: Grant content and signing

The retrieval grant (C.6 VC) SHALL be signed by the per-relationship grant key
and bind audience (authenticated company identity + verifier key), canonical
`scope_RP`, company encryption key, opaque record version, `ref_RP`,
`anchor_RP`, custodian endpoint/key, resolution ciphertext, lawful triggers
(from `regulatory-demand`, `sar-escalation`, `statutory-production`),
`legalHold` (basis `aml-record-keeping`, retention e.g. `P5Y-post-relationship`,
revocation note), snapshot hash, and wrapped share — and MUST NOT expose the
root DID, global enrolment key, raw record digest, or another company's
artifacts (Spec C.6).

#### Scenario: Consent encodes the override

- **WHEN** the holder approves a CDD onboarding
- **THEN** the consent receipt's `legalBasis`/`rightsAndExceptions` record the
  statutory-retention override explicitly rather than implying erasability.

### Requirement: Consent freezes the canonical body; digest follows signature

C.6 defines `packageDigest` over the canonical grant body **plus the holder's
signature**, which circularizes if the wallet merely "detects a digest change
after consent". Operation order is normative: freeze the **canonical unsigned
grant body bytes** at consent (bytes displayed = bytes hashed); sign exactly
those bytes; compute `packageDigest` over canonical body + signature; bind the
presentation challenge and the countersigned provisioning receipt to that
digest. The wallet MUST refuse to sign when the body presented at signing
differs by even one byte from the frozen consent bytes, and MUST re-consent on
any change (Spec §10.10 Phase 2, C.6).

#### Scenario: Post-consent swap caught by canonical bytes

- **WHEN** any artifact (anchor, locator, trigger set, encryption key) changes
  between consent and signing
- **THEN** the frozen-bytes check fails before signing, the holder re-consents
  to the changed set, and a canonical-byte fixture pair (consent bytes vs
  swapped body) ships in the conformance corpus.

### Requirement: Final provisioning evidence reaches the company intact

Every party's actual inputs SHALL be named, not implied: the wallet obtains
and journals **two separate holder approvals** — approval #1 covering the
custodian disclosure (the first proof names the company: which company the
holder is dealing with becomes visible there) BEFORE that proof is sent,
and approval #2 covering the frozen grant body BEFORE the completed grant is
signed — each its own consent-journal entry, each testable to decline
(round 4; consent spec); the wallet sends the **identical signed package
bytes** to the company (grant) and to the custodian (countersignature), **and
delivers to the company its own holder presentation bound to the final
`packageDigest`** (the only holder proof in the flow that arrives *after* the
digest exists — the earlier custodian proof precedes it)**. The C.5 approval
receipt **attests to a delivery the company actually received, so it cannot
ride inside it**: the wallet finalizes the C.5 record of approval #2 only
**on confirmed delivery** — the company's acceptance acknowledgement (or the
deployment transport's named delivery confirmation) — and sends it as a
follow-up leg bound to the `packageDigest`; the company is obliged to retain
it, and its AML record is complete only when the receipt arrives (§10.10).
While delivery is unconfirmed the journal keeps the general consent rule's
`outcome-unknown` — the pre-send record and `packageDigest` pin approved
content but cannot distinguish delivered from undelivered. A crash resolves
without new approval: recovery reconciles the outbox, and **only after the
delivery confirms** finalizes and sends the follow-up; until then the entry
stays `outcome-unknown`. The
custodian takes the package to escrow for
the recovery-path check and delivers the **countersigned provisioning
receipt** to the company (by the transport named in the deployment profile —
the diagram is normative); the company verifies, before onboarding: hash
equality between **the received C.6 VC bytes alone** and the receipt's
`packageDigest` (the digest is computed over canonical body + signature and
can never include a transmitted envelope that carries it); **the holder's grant signature against the grant key
bound in the receipt** (a distinct fact from the private presentation —
§10.10/C.6 require both); **the holder presentation under that same
digest**; **decryption and validation of the company-wrapped share**
(usable to the company, bound to the snapshot, not merely present);
both countersignatures; recipient-key binding; challenge; freshness; and
**current accreditation of both countersigning providers** — the custodian's
and escrow's keys must belong to entries ACTIVE on the applicable Trusted
List at verification time, because §10.10/C.6 require accredited keys and a
genuine signature from an expired or revoked provider key is insufficient.

#### Scenario: Crash between dispatch and receipt finalization

- **WHEN** the wallet dies immediately after the company accepts the package
  dispatch, before the C.5 receipt was finalized, and later restarts
- **THEN** recovery reconciles the outbox and keeps the entry
  `outcome-unknown` until the delivery confirms — it does NOT finalize a
  receipt for an unconfirmed delivery — then finalizes and sends the C.5
  bound to the same `packageDigest` without asking the holder to re-approve;
  a company that onboarded but never received the receipt flags its AML
  record incomplete rather than re-running the whole flow, and a delivery
  reconciled as never-sent is re-dispatched once, still without re-approval.

#### Scenario: Exchanged holder proof from two sessions rejected

- **WHEN** two valid concurrent provisioning sessions run and, at delivery,
  each company keeps the **other session's holder presentation** while the
  package bytes and countersigned receipt stay correctly paired (so the
  digest equality between package and receipt still holds)
- **THEN** both company verifiers reject on the holder-presentation binding
  — the proof must verify under the exact `packageDigest` delivered to that
  company — and the same suite covers a wrong recipient key and an
  unavailable escrow inside the authorized processing boundary, each with
  its named failure. A receipt-only swap would NOT exercise this check, so
  the test is specified to move the proof, not the receipt.

#### Scenario: Company reopens its records and refuses on each weak link

- **WHEN** a successful onboarding is re-audited: the company reopens its
  retained records, re-verifies every signature (grant key, presentation,
  both countersignatures), confirms both provider keys were ACTIVE-accredited
  on the Trusted List at verification time, validates its share locally, and
  confirms the retained holder-approval receipt matches approval #2 for that
  package; separately, three refusal fixtures run — an invalid grant
  signature with otherwise consistent package evidence, an undecryptable/
  wrongly bound company share with otherwise consistent evidence, and
  countersignatures that verify under custodian and escrow keys whose
  accreditation had EXPIRED at onboarding time
- **THEN** the successful audit reproduces acceptance with no missing artifact,
  and each refusal fixture yields onboarding refusal naming its weak link
  (grant-signature-invalid / share-unusable / provider-not-accredited)
  rather than a generic failure.

#### Scenario: Declining at either approval point stops the flow cleanly

- **WHEN** the holder declines approval #1 (custodian disclosure) or approval
  #2 (frozen grant body)
- **THEN** declining #1 sends the first proof never at all (the custodian
  learns nothing company-identifying), declining #2 sends nothing further to
  company or custodian after the earlier permitted steps, and the journal
  records which stage ended with what the counterparty had already learned.

### Requirement: Wallet relay limits — share custody never localizes

The 2-of-3 share set is custodian / company / escrow (C.6): the wallet relays
the grant VC and the **company-wrapped** share only, MUST NOT hold or process
custodian or escrow shares, and MUST NOT simultaneously hold two of the three
shares for one snapshot. Provisioning UI states which party holds what, so no
implementation co-locates enough material to reconstruct the snapshot (review
finding 17).

#### Scenario: Two-share co-location refused

- **WHEN** a provisioning flow proposes handing the wallet a second share
  alongside the company-wrapped one
- **THEN** the wallet refuses and records the protocol deviation, and
  acceptance tests cover company+escrow recovery inside the authorized
  processing boundary (wallet receives no plaintext).

### Requirement: Status visibility without tipping off

The wallet SHALL surface the generic attestation-status state (e.g.
`review-required`) named in each provisioning receipt, and MUST NOT render
screening/SAR reasons. Timeline made exact against whitepaper §10.10: the
`sar-escalation` TRIGGER appears once, on the approval sheet, as authorized
grant content (bytes displayed = bytes hashed); after INVOCATION the wallet
surfaces NOTHING — no receipt appendage, no status delta, no notification
(the disclosure obligation runs to authorities, not to the holder, and a
wallet-side "SAR notified the holder" claim would be nonconforming);
`sar-escalation` and FIU disclosures remain absent from
holder-visible surfaces by design (Spec §10.10 Phase 3–4).

#### Scenario: Flag appears

- **WHEN** a relationship flips to `review-required`
- **THEN** the holder sees the generic state and the company/custodian names,
  with no reason inferred in the UI.

### Requirement: Grant revocation scope

Revoking a retrieval grant in-app SHALL block *voluntary* release going
forward, and the UI MUST state that revocation cannot defeat compelled
disclosure or statutory retention (Spec §10.10, §15.5).

#### Scenario: Revoke after relationship ends

- **WHEN** the holder revokes a closed relationship's grant
- **THEN** the confirmation restates the five-year-style retention override from
  the receipt rather than promising deletion.
