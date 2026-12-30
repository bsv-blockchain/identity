# certifier

Issues the tier-1 passport certificate (`assert/passport-tier1/v0`) after re-verifying ICAO 9303 Passive Authentication.

## Endpoints (all BRC-103 mutually authenticated except `/health`; unauthenticated requests get 401)

`GET /health` answers `{ "ok": true, "identityKey": "<certifier public key>" }` without auth and without logging. The app's issuer toggle uses it to see the certifier is up, and Settings > Certifier reads the identity key from it when a tester sets their own certifier.

- `POST /verify` `{ sodB64, mrz, claims: VerifiedClaims }`
  - re-runs Passive Authentication against the CSCA list, then checks the claims against the MRZ
    (issuing state, names, nationality, birth date, expiry; names compared in MRZ form, a truncated
    name accepted by prefix only when the 39-char name field is full; full dates must match exactly,
    with birth year 19yy if yy is above the current two-digit UTC year, else 20yy, and expiry 20yy).
    A document whose expiry is before today (UTC) is rejected after PA with `document-expired`.
  - ok: stores the claims in memory for 10 minutes under the caller's identity key and returns
    `{ ok: true, payment }`. `payment` is a BRC-29 payment of 1000 sats to the caller
    (`{ tx: AtomicBEEF, derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex: 0 }`,
    ready for `internalizeAction` with protocol `wallet payment`). A repeat request from the same
    authenticated holder for the same verified SOD returns the saved remittance. A different
    holder or SOD sharing a reservation receives no payment. The daily limit is 50,000 sats UTC.
    If no receipt is available or the limit has been reached, `payment` is null.
    An unresolved reservation also returns `paymentPending: true` and an opaque `requestId`.
  - failure: HTTP 422 `{ ok: false, reason }`, reason one of `sod-unparseable`, `signature-invalid`,
    `algorithm-unsupported`, `issuer-not-established`, `dg1-mismatch`, `document-expired`,
    `claims-mismatch`.
    Malformed body: 400 `bad-request`.
- `POST /signCertificate` — BRC-53 issuance (what `acquireCertificate({ acquisitionProtocol: 'issuance' })` calls).
  Requires a prior successful `/verify` by the same identity key (else 422 `not-verified`); the
  decrypted fields must equal those claims plus a valid `holderDid` (else 422 `claims-mismatch`).
  Stored claims are consumed by the attempt.

### `holderDid` is holder-asserted

The `holderDid` field in the certificate is whatever DID the holder put in the request. The
certifier checks its format only (`isValidDid`); it does not check that the holder controls that
DID, or that the DID was created by the same wallet. In 0.1, verifiers must not treat `holderDid`
as vouched for by the certifier: the certificate binds the passport claims to the holder's
identity key (the certificate subject), not to the DID.

## Privacy

No request body, MRZ, SOD or claim value is logged, persisted or echoed in errors. Logs carry only an
event name and the identity key / serial / DID. The issuance record lives in `data/issued.jsonl`
(`{ serialNumber, holderDid }` per line).

### Pausing and replacing a card

Deploy this service before offering card controls. `POST /certificateStatus` takes `{ network, serial, action }`. Use authenticated SDK requests with the configured issuer identity pinned and payments disabled. Check the returned issuer, serial, network and state. No passport fields are needed.

- The authenticated holder may `check`, `pause` or `replace`. A replacement request immediately pauses the old serial. Retrying cannot undo a pause. A lost response means the requester must check again.
- An authenticated verifier holding the signed card may use `verify` to see `issued`, `paused`, `replaced`, `revoked` or `unknown`. Pending replacements appear paused. Reject anything except `issued` when a current status is required, including errors and missing records. Validate the signature, holder proof, expiry and any required network evidence separately. A status query tells the issuer who asked about a serial.
- A card signed before status tracking returns `unknown`. Do not infer that it is active. The service stores a status and holder-key hash under a digest of network, issuer and serial. These records are linkable to the issuer's logs. A missing status record on a tracked retry blocks replay. Restoring a stale registry could undo a cancellation. Reconcile all decisions before restarting after a restore.
- This controls acceptance at services that consult this registry. It does not spend the revocation output, lock devices, rotate wallet keys or end existing sessions.

For a decision, independently verify the person and their authority over both cards using the issuer's established identity checks. Possession of a compromised key, matching DID text or a new passport scan alone is insufficient. Issue the new card to the verified replacement wallet through the normal issuance flow. Check the two serials against the reviewed case. The tool can check issuance and a different wallet, but only the operator can confirm that the same person owns both.

Stop the single writer and use `pnpm --filter certifier exec tsx scripts/certificate-decision.ts` with a reviewed JSON object on standard input. Include `chain`, `issuer` (compressed public key), `serial` (old card), `decision` (`resume`, `revoke` or `replace`) and `verified` set to true. For replacement also supply `replacement` (new issued serial). A replacement or revocation is terminal. Restart and check both statuses. Keep identifiers out of command history. Never request the user's words or backup.

### Certificate retries

Deploy the certifier before the mobile build. Stop older writers first. Use one writer with a private, persistent local filesystem. Back up `data/issued.jsonl.status/`, `data/issued.jsonl.requests/`, `data/issued.jsonl`, the sponsorship ledger and the operator wallet consistently. Never split the request directory between replicas or restore it in isolation. Older issuance logs alone cannot reconstruct a pending request.

Each request is scoped to the network, issuer, authenticated subject, verified document digest, holder DID and certificate type. Exclusive creation reserves the operation before preparing the revocation output. The private files include hashes of the operation and encrypted request, server nonce, serial, transaction ID and signature. They are linkable to the audit log. Restrict access and review retention before deployment. No client keyring, raw document or certificate fields are stored here.

- Repeat verification is required. The exact client request can resume submission of the recorded transaction or retrieve the same signature. A renewed document with a new verified digest is a different operation.
- HTTP 409 means the original request needs attention. Retry from the original installation. If the draft exists, reconcile its transaction ID with the operator wallet. If only the reservation exists, check for an unsent or submitted action before any intervention. Never delete a reservation based on its age.
- A lost client request, replacement phone or intentional reissue for the same document may need issuer assistance. Preserve the records and review the original credential’s status before reissue. There is no automatic override. Replaying a signed response does not establish current revocation status or chain finality.

### Checking a delayed setup

Deploy the updated certifier first. After a pending verification, the app can call authenticated
`POST /setupStatus` with only `{ requestId }` twice in the foreground or on manual retry.
The same holder and document use the same sponsorship ledger and receipt. The random request ID
lives only in the current in-memory claims entry. Checking it never refreshes the 10-minute
lifetime. Expiry, replacement, consumption, a restart or a different caller returns HTTP 409.
Older services provide no ticket, so the app asks before resending passport details.

The app can use an existing completed digital ID after verification. A new ID requires an accepted
receipt from the chosen service. The wallet only uses that receipt and its change for setup.
Without coverage the holder can leave and try later.

### Sponsorship storage

Run a single certifier writer per funding wallet and network with a private, persistent data
directory. The append-only `data/sponsorship-<chain>-<publicKey>.jsonl` file stores hashed holder
and document identifiers, the UTC reservation day and the payment transaction and remittance.
Treat these linked records as sensitive. Restrict access, protect backups and review retention
before deployment. Deleting, rolling back or splitting the ledger can allow duplicate payments.
Earlier in-memory reservations cannot be recovered automatically.

All writers must use the same local filesystem with exclusive file creation, durable flushes
and a private directory. Use one service instance in normal operation. Each ledger change acquires
an exclusive `.lock` file and reads intervening entries before checking eligibility or appending.
This protects overlapping restarts on the same host. Separate replicas or rolled-back copies
cannot coordinate. Stop older versions before upgrading. They do not understand draft entries.

1. Prepare the public keys, recheck eligibility under the lock and flush the reservation before asking the wallet for a payment.
2. Prepare with `noSend`. Verify the transaction ID, amount and destination. Flush the complete
   signed payment and remittance before submitting with `sendWith`.
3. Require a matching submission acknowledgement. Record it before returning the payment.
   Repeating verified requests for the same pair can resubmit only that draft or retrieve the
   saved receipt. Acknowledgement does not establish network confirmation.

A successful passport check can return `payment: null` with `paymentPending: true`. A reservation
without a draft stays reserved. Check the funding wallet for an earlier spend or an unsent action
and reconcile it before intervening. A malformed ledger stops startup. A write failure pauses
payments in that process. Brief lock contention is retried. A crash can leave a lock behind.
Stop all writers, preserve the ledger, check the last reservation and transaction against the
funding wallet and verify that no writer remains before removing an orphaned lock. Restart one
writer and retry the original verified pair. Never delete or truncate the ledger to resume payments.

## Run

```sh
cp .env.example .env   # set SERVER_PRIVATE_KEY, put the CSCA master list at CSCA_PEM_PATH
pnpm --filter certifier dev
```

Startup needs the wallet storage server at `WALLET_STORAGE_URL` to be reachable (the wallet is
made available against it before the HTTP server listens) and a parseable CSCA PEM; otherwise the
process exits with an error. The wallet must hold funds (default change) for sponsor payments and
the 1-sat revocation output of each certificate.

### Your own certifier for the app

A tester can point the app at their own certifier (Settings > Testing > Certifier in the app). The app needs https on a public hostname, so put this server behind a tunnel. With a real passport, the tunnel must end TLS on your own machine (for example Tailscale Funnel, or your own domain and certificate), not decrypt it on the way like a quick `cloudflared` tunnel does: BRC-103 signs requests but does not encrypt them, so `/verify` bodies would be readable there. Real passports also need the real CSCA master list at `CSCA_PEM_PATH` (see the app README, Master list); the test CSCA trusts only the Utopia passports. Compare the identity key the app shows with the `server.started` log line.

## Test passports (local testing only)

```sh
CSCA_PEM_PATH=./test-passports/csca.pem pnpm --filter certifier dev   # trust the test CSCA for this run
pnpm --filter certifier make:test-passports                           # regenerate (new CSCA + passports)
```

`test-passports/csca.pem` holds synthetic CSCAs for the fictional state Utopia (`C=UT`), and `apps/mobile/src/dev/testPassports.json` holds passports signed under them (ICAO specimen data, from `test/fixtures/makeSod.ts`). The signing keys are discarded when the script exits, so nobody can sign more passports under this CSCA. `server.ts` refuses to start with `CHAIN=main` if `CSCA_PEM_PATH` holds any `C=UT` CSCA. `test/testPassports.test.ts` checks that the committed passports pass Passive Authentication and the MRZ claim check. A verified document and holder can receive one sponsorship. Restarting keeps reservations and receipts. Use a fresh synthetic document and holder for a separate funded test.

## Funding the wallet

```sh
pnpm --filter certifier fund:address            # fresh address of the certifier wallet
pnpm --filter certifier fund:sweep <address>    # take what was sent there into the wallet
```

Both read `SERVER_PRIVATE_KEY`, `CHAIN` and `WALLET_STORAGE_URL` from `.env`. Each address is a BRC-29 key of the wallet with a random derivation, stored in `data/funding.json` (gitignored); the sweep needs that entry, so keep the file until the address is swept. The sweep reads the address's coins from WhatsOnChain, internalizes each paying transaction as a `wallet payment` into default change (labelled `certifier funding`) and records the outputs, so re-running it is safe. An address made on one `CHAIN` is refused on the other.

## Live testnet end-to-end (`scripts/e2e-testnet.ts`)

A manual check, not a package script: see the header of `scripts/e2e-testnet.ts` for the steps (local storage, funded `CHAIN=test` wallet, and an HTTPS tunnel, since `@bsv/sdk` only issues from an HTTPS public hostname). It runs the app's identity-core client against an in-process certifier that trusts a synthetic CSCA generated for the run, prints txids and the certificate serial, never claim values, and records issued certificates in a temp directory, not `data/issued.jsonl`.

## One-time card status checks

Deploy the updated certifier on HTTPS before testing live checks. Both phones must use this issuer key and network. The authenticated `POST /presentation` route uses the same registry as the card controls.

1. The requester sends `create` and the network. The service replaces any outstanding request from that wallet. The phone displays the issuer key, network and random request ID as a QR code. There is no URL in the code.
2. The holder compares the eight-character code in person and approves with a fresh device unlock. The phone sends `confirm`, the ID, network and selected serial to its own pinned issuer. The issuer accepts a single response from a different authenticated wallet with a matching issued record.
3. Only the original requester can `redeem` or `cancel`. An unanswered request returns `waiting`. Redemption rechecks the registry and consumes the answer. The response includes the issuer, network, request ID and result. It omits the holder key, serial and passport fields.

The issuer can correlate the two wallet keys with a serial. Exclude request bodies from infrastructure logs. Pending requests expire after two minutes. They live in one process with a cap of 1,000. A restart loses outstanding codes. Route all steps to that process and rate-limit creation before any public rollout.

This confirms only a registry entry for the responding wallet. Anyone with the QR and an eligible wallet may respond first. A forwarded request can mislead participants. It does not authenticate the person in front of you, prove age, check passport expiry at the server or provide portable evidence. Do not use the result for identity or age-gated access. The recipient can retain a screenshot.
