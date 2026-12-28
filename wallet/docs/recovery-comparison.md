# Recovery on the social-recovery branch

The original proposal, *Recovery contacts for Assert* and *Assert recovery after total loss* (27 December 2026), distinguished two goals. The first was to restore the same wallet key with 24 words. The second was to rehearse a future alternative using a separately stored owner card and either of two trusted people. The proposal deferred real helper-held secrets until independent review of custody and delivery.

The branch delivers the first route and an offline rehearsal of the second. **Someone who loses the phone and all copies of the words still cannot recover the key from a sample card, their contacts, a passport or the issuer.** A new wallet starts a separate identity. Access to previous services depends on their own re-verification processes.

## After 14335e0

**Settings → Recovery** brings the phrase, file, contacts, transfer and emergency help together. It highlights interrupted imports and changed records. The same signed history check governs ID setup and backup. A holder can add a later compatible file or repair missing evidence after review. Pending requests stay on the original phone while protected references accompany independently verified records. Deliberately removed certificates stay excluded while other compatible records can be restored. The [transfer guide](recovery-implementation.md) describes the checks and remaining limits.

## After 1678863

[Moving the same wallet](recovery-implementation.md) now supports a portable encrypted snapshot of completed identity records. A clean phone can check the file against the words before setup. A separate import restores the signed records and receipts. Recovery progress shows which evidence is available on this phone and which checks need the issuer or service. The holder must have made the file before losing access. A copy can be stale and cannot restore a payment history.

The internal assisted trial lets two helpers enroll independently and tests reconstructing a disposable key from the trial card plus either helper. It does not activate a wallet. The original harmless practice and its reminders remain available. No production recovery authority has moved to contacts.

## What changed through 1678863

The first implementation was [84146ca](https://github.com/bsv-blockchain/identity/commit/84146ca). [e438609](https://github.com/bsv-blockchain/identity/commit/e438609) was the last revision before this reassessment.

| Situation | First implementation | At e438609 | After reassessment |
| --- | --- | --- | --- |
| Helper readiness | Disposable QR practice with either helper. One plan date. | Better expiry and stale reply handling. Still one date. | Each paired helper has a local rehearsal date and an annual reminder on the practice screen. A legacy date stays at plan level. Removal clears the helper’s date. |
| Correct words on a fresh phone | Key installation counted as success. Home opened the database later. | Checks storage before success and permits independent comparison with the old phone. | Keeps the checks and lists what the holder should verify afterward. A working key alone says nothing about credentials or service access. |
| A valid but different phrase | The holder could authenticate and replace the wallet, including when ownership was uncertain. | Switching is disabled by default. Deliberate internal switches journal the operation and retain encrypted files. | Keeps that default. An activated replacement can recover from a missing destination after registration if the previous generation and file survive. |
| Missing local records | No separate decision on starting empty. | Most cases required consent. A surviving public marker alone could bypass it. Loss just after activation could block all progress. | Matching words, a separate choice and device authentication are required even for the marker-only case. A consistent first-restore decision can bridge missing registration writes. Conflicting evidence still pauses setup. |
| Lost digital ID progress | One sealed progress record. | Two records and transaction checks. Missing progress could still lead to a first-ID question despite prior activity. | Rebuilds from one acknowledged matching issuance and document pair. Incomplete or contradictory history pauses. A missing known reservation cannot authorize another request. A missing core state table stops opening. |
| Issuer response lost | A new request could generate a new certificate. | Fresh passport verification could repeat issuance. | Reuses the encrypted request, serial and revocation output after fresh verification. A separate verified document can start a new issuance. A different request for the same document, holder, DID and issuer needs review. |
| Sponsorship delayed | Less waiting infrastructure, with weaker payment matching. | Exact receipts and signed drafts, but key lookup could strand a reservation and a storage write could stall verification. | Lookup precedes reservation. Storage waits are bounded without releasing the active writer. After successful verification, a pending sponsor decision allows existing-ID use or explicit fee review when funds are available. |
| Database disappears during use | A cached wallet could outlive its database. | Cold opening stopped while a cached job could still begin. | Jobs recheck registration, marker, active generation, journal and file presence. Idle connections close before empty recovery. |

## Where the user still pays a cost

- **More checks.** A device prompt may recur when storage or native protection changes. One redundant prompt was removed during empty repair. A locked device or contradictory record can still prevent progress. Preserve the installation and use the written words on another trusted phone if available.
- **Harder switching.** A legitimate user with two backups loses the first version’s convenient switch. Keep distribution builds on one wallet until the [device checklist](release-0.1-checklist.md) passes. An encrypted file left on a phone still requires the correct key and usable records.
- **More state to preserve.** Late operations can block deletion or switching even after the visible wait ends. A new phone with only the words cannot rebuild absent transaction history or finish a missing encrypted certificate request. A replacement credential for the same document needs an issuer process. The app has no automatic reissue override.
- **More issuer responsibility.** The certifier now retains linkable request fingerprints and transaction receipts alongside the issuance log. Deploy the [issuer changes](../services/certifier/README.md#certificate-retries) first. Older issuers cannot deduplicate a lost reply. Issuer downtime affects certification and sponsorship. The issuer has no role in unlocking a wallet or practicing recovery.

## What remains unproven

A copied phrase continues to work after restoration. The exposure checklist cannot revoke it. An old phone comparison is optional, so a valid unrelated phrase can still be selected on a blank phone. Practice codes convey no authority. A local practice date cannot establish that the other person is still reachable.

Before distribution, test physical device lockouts and biometric changes, interrupted transfers with low storage, real two-phone practice, live submission acknowledgement and issuer restart with a disposable wallet. Measure successful recovery, prompt count, abandonment and whether people can distinguish a working key from restored credentials. No comparative usability study has established that this version is faster.
