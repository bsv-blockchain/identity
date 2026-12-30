# Release 0.1 checklist

## Device checks

Run on a physical iPhone with a device passcode and Face ID enrolled, using a development build (`apps/mobile/README.md`). The wallet's data stays on the phone in every mode; Task 10 (certifier mode) needs only the certifier (below).

### Task 9: wallet and recovery phrase gate

iOS keeps keychain items after the app is deleted, so "fresh install" here means a phone that never had the app with this bundle ID, or one where the `assert.*` keychain items were removed (for example by erasing the device, or by changing `ASSERT_BUNDLE_ID` for the build).

1. Fresh install, launch. The app opens the Welcome screen, not the home screen.
2. Check that “Restore or help” is legible and tappable on a small phone with large text. Return to Welcome, then choose “Skip to wallet setup” or finish the introduction. Complete any device prompts. Home opens with the backup still pending.
3. Go to Settings → Recovery phrase → “I'm ready”. Write down the 24 numbered words, six at a time. Never use a real wallet for this test.
4. Tap “I've written them all down”. The check asks for three words by position. Verify that swiping back is disabled and “Show my words again” returns to the words.
5. Pick a wrong word. All three choices should lock. Check that tapping another answer cannot advance or mark the backup complete.
6. Tap “Try a new check”. Answer all three questions correctly in a single attempt. Tap Done. Verify “Quiz passed” in Settings. Under “Move to a new phone”, authenticate to show the temporary comparison code and full public key.
7. Force-quit and relaunch. One Face ID prompt appears before the identity key is shown. Cancel it: home shows an error, no new key is made (relaunch again and the key from step 6 still appears after unlocking).
8. Relaunch and unlock. The identity key is identical to step 6, and the Welcome screen is not shown.
9. Face ID re-enrol: Settings > Face ID & Passcode > Reset Face ID, enrol again. Relaunch, unlock with the new Face ID (or the passcode). The same wallet loads: the identity key is identical to step 6.
10. Passcode-only device (no Face ID enrolled, or Face ID turned off for the app): complete steps 1–6 using the device passcode when prompted. Relaunch asks for the passcode and shows the same identity key.
11. Settings > Testing has no Wallet storage row. Through setup and the whole Task 10 flow no request goes to any wallet storage host (only the certifier, the chain services and the header service).
12. Over a build that had a storage server chosen under Wallet storage: the wallet opens on the phone with the same identity key; certificates kept on that server no longer show.
13. Settings > Testing > Certifier > My certifier with your certifier's tunnel URL: Save shows its identity key, matching the certifier's `server.started` log line. With the certifier stopped, Save says no certifier answered and nothing changes. With `https://localhost` or an IP address, it refuses before any request.
14. Restore on a fresh install: Welcome → Restore or help → My 24 words. A misspelled word says "Check the words…" without repeating any word. Compare the full key with Settings → Recovery → Move to a new phone on the original phone before confirming. The words restore the wallet key. They do not transfer the original phone’s certificates.
15. Open Settings → Recovery → Check my recovery options → Check my 24 words. Cancel authentication, then retry. Enter the correct backup and a different valid backup. Confirm that neither changes the current key, backup status, certificate list or ID history. Repeat from Move to a new phone.
16. Background the app during word entry, reveal and the quiz. Check that the app switcher hides the words, returning never displays them, and a fresh unlock is required before revealing them. Check that the phrase cannot be exported with a copy button.
17. Test cancellation, temporary lockout and unavailable biometrics. Verify retry and offline help. Check that no failure starts creation or offers deletion as a shortcut. On a disposable device, test key invalidation and repair with the matching words. Verify that only the original identity is opened.
18. Enter a different valid phrase through Restore or help and through `assert://restore`. Ordinary builds must stop at the mismatch. On a clean device the identity is unverified until the user compares it. Check the lost-phone, exposed-words and lost-everything advice. Verify that no issuer action is implied.
19. Settings → Delete wallet from this phone requires its own check. Interrupt after removing the marker and again during key deletion. On relaunch cleanup should finish before Welcome. Confirm no wallet, photo or wallet database remains for the configured network.

### Device-only recovery regression checks

Use disposable wallets on dedicated devices. Keep words and codes out of recordings, analytics and reports.

1. Interrupt first creation and legacy migration before and after the marker write. Verify one key, a readable database, correct creation history and no false backup confirmation. With a corrupt descriptor, deletion must stop before touching any record.
2. Interrupt deletion, then simulate losing the SQLite journal alone. Normal opens and phrase routes must stay blocked. Check cancellation and renewed device authentication. Verify no data remains after successful cleanup.
3. Interrupt a committed restore and remove only its staged native secret. Try a wrong valid phrase, a different network, cancellation, lockout, and finally matching words. Verify that only the committed identity can finish. Fail provider registration and confirm the previous alias and state remain intact.
4. Test iOS reinstall and phone-to-phone transfer with real encrypted fixtures and pending WAL rows. Test missing and damaged files, unrelated words, conflicting settings and canceled repair. Compare hashes of the original files before and after each preview. Verify recovered records separately from issuer status. Inspect Android cloud and device transfer results for both preference stores.
5. On API 24–29 test sensor unavailability, missing hardware, no enrollment and enrollment changes. Verify explicit consent, cancellation and no transient downgrade. Simulate failed preference writes and power loss on real hardware.
6. Compare two phones offline. Include a wrong wallet with similar abbreviated keys, stale QR, incorrect clock, wrong network, camera denial and manual comparison. Confirm that preview can be abandoned, an unverified restore needs a second decision and a restored key is labeled separately from quiz completion.
7. With VoiceOver and TalkBack, check word position, extension, expiry and background clearing on entry, preview, reveal and quiz. Check that incident notes distinguish requests from personal confirmation, disappear on exit and trigger no external messages.
8. Open reveal, authenticate, close to the introduction and reopen it. Repeat with hardware Back, screen lock, backgrounding and a wait exceeding two minutes. Require a fresh hold and device check each time. Verify quiz handoff and failed status writes, retry, and direct navigation to scan before backup.
9. Background an open wallet, dismiss the unlock check, reopen help and return. Confirm the lock remains, including over a modal. Lock again during unlock. Confirm no stale success unlocks it. Ensure a paused issuance does not submit twice.
10. Delay a DID write, verification, certificate acquisition, face check, portrait save and sponsorship separately. Cancel each flow. Try deletion immediately and after completion. Confirm no stale record or result appears under another wallet, network or passport read. With only legacy or sealed history present, creation must stop.
11. Give a legacy file and an encrypted file different records. Preserve both on conflict. Interrupt export, validation, rename and acknowledgment. Confirm records, ownership and integrity after each retry. Test low space, a duplicate owner, unreadable WAL, failed provider registration and a failed monitor drain. Check that startup and deletion remove only owned preview files.
12. Lose just the selection journal before and after activation. Require matching words and fresh authentication for unpublished restore repair. Cancel and retry discarding an unused setup, then verify the previous key or empty phone. Refuse to discard any previously used generation. Simulate an unreadable stronger handle and verify the previous one still works on a cold launch.
13. Background at every restore prompt, after success before Open my wallet, and after replay. Cancel the device check, retry and confirm the first Home read succeeds without an interruption error. Delay a phrase check past expiry, switch review screens and test explicit extension. A late result must never restore the entry.
14. Interrupt creation after activation and before writing the marker, then remove the native handle. Check authenticated restart, interrupted cleanup and refusal with any previous history. Interrupt protection upgrades before and after each descriptor write. Verify that deletion leaves no unused handle.
15. Interrupt first database initialization, then restart with an unknown destination or sidecar. Retain all unexpected files. After a migration rename, change a single record in the source without changing counts, including a committed WAL-only edit. Keep both versions. Verify shared data and wrong-network files are refused before schema changes.
16. Delay one sponsorship while a second arrives. Test retries, failed writes and independent acknowledgement. With missing, empty, unrelated and still-sending DID responses, retry the same signed transaction. Check independent network observation separately from local submission.

17. Let a pending restore expire, then complete or reject it after five minutes. Confirm no second entry is possible while it settles. Repair must start with an empty field. Repeat after backgrounding and with a delayed quiz retry.
18. Remove a user with certificates, break a user reference without a foreign key, truncate a ready file and leave a stranded WAL. Preserve each damaged file and block registration. Remove the entire database separately and verify only matching words, explicit consent and fresh authentication allow empty records.
19. Interrupt initial registration before the file move. Lose protection after the marker write, leave a practice record, cancel device confirmation, then retry. Verify that real usage prevents discard. Remove either setup descriptor and both the marker and native handle separately. Test contrary backup flags and the upgrade quiz.
20. Stop before and after the first DID action and the following save. Check the original transaction is reused. Lose the sealed copy, then both copies. Verify existing action history triggers a check. Repeat on a physical device with low storage.
21. Lose the verification reply or interrupt local payment storage. Retry with the same and different authenticated holders and documents, including across restart. Verify a single spend. Check the UTC cap and uncertain-spend reservation. Test malformed payments, older failures alongside new payments and manual retry after three failed sessions.

22. Leave registration for wallet A, remove the marker and vault, then provide valid words and records for wallet B. Verify the app identifies A as the last wallet and leaves both files unchanged. Remove the registered file during the protection prompt. The app must stop before creating empty records.
23. Stop after the first file move, readiness write and backup write in separate runs. For creation, lose the native handle and cancel discard at authentication. Confirm a second authenticated attempt sets aside only the unused ciphertext. Verify a sidecar, earlier wallet or history blocks discard. For restore, lose the database and require matching words, a separate empty-records decision and fresh authentication. Lose both staging copies separately and verify a conflicting owner blocks completion.
24. Drop both certificate tables from a registered test copy and remove the user from a legacy copy. Verify neither opens as a new wallet. Repeat with an older complete schema. Confirm no file is overwritten.
25. Interrupt a document request before saving its reference and again after signing. Check unsigned cancellation, failed cancellation, a matching signed transaction and a conflicting transaction. Restore with empty records and an unfinished sealed request. Check that the app directs the holder to the original wallet or issuer.
26. Hold a restore open past 15 seconds and the phrase timeout. Open and dismiss help. Verify the words stay hidden, saved progress stays intact and a second operation cannot start.
27. Remove an unacknowledged payment before retry. Require the exact receipt and a positive wallet response. Stall an older payment and time the new check. With a disposable ledger, overlap writers and stop one before and after draft persistence and submission. Confirm pending status, original transaction reuse, protection of orphan locks and the recovery steps in the certifier README.
28. On separate disposable installs, lose the database after activation, restoration marker, wallet marker and registration writes. Repeat with only the full marker left. Require explicit empty-records consent and device authentication. With the database intact, remove both staging copies before registration and verify a consistent first restore resumes.
29. Remove the active database during an idle session. Verify the next wallet job stops and matching-word repair closes the old connection. Repeat with a running job and check that switching waits.
30. Lose both digital ID progress copies with a complete transaction pair, then with only one action. Verify the first recovers the same ID and the second pauses. Remove the progress table itself and confirm no new table is created.
31. Drop a certificate response and restart the issuer with its request files. Retry on the original phone. Check one serial, one revocation output and one audit entry. Repeat after interruption before draft persistence and after local import. Check that a different request for the same credential pauses.
32. Stall sealed payment storage and confirm retry guidance appears while the original wallet stays pinned. Simulate pending sponsorship after passport verification. Test a completed ID, missing coverage, unresolved history and a mixed balance. Only the matching receipt and its change may fund setup. Check that the two foreground retries send only a request ID. Test expired tickets, an older server without tickets and an interrupted signed request with unrelated inputs.
33. Pair two practice helpers and rehearse with one. Verify only that helper gets a date. Remove that contact and check that the other person’s history is unchanged.

### Release gate for switching wallets

Keep `EXPO_PUBLIC_ENABLE_WALLET_REPLACEMENT` unset for distribution until review and the checks below pass. Use only disposable wallets on dedicated devices. Do not record, screenshot or log the phrases.

1. On an internal build with the flag set to `1`, test on physical iOS with passcode only and with biometrics, Android API 24–29 in both supported protection modes and Android API 30+ with device credentials. Include a v1 wallet, an already restored wallet, text scaling and screen readers.
2. With two separate backups, review the mismatch, cancel, then confirm deliberately. Cancel each OS prompt in turn. Verify the current wallet is unchanged before commit. Try an unreadable database, full storage, a failed native save, a busy monitor and a second concurrent request.
3. Force-stop and reboot at each preparation, selection, publication, alias retirement and cleanup boundary. Before selection, only the previous identity may open. After selection, only the new one may open. Repeated interruption must be safe. When verification fails, pause without issuing, signing, broadcasting or deleting evidence.
4. Remove the candidate alone after a committed decision. Test missing and mismatched previous-generation evidence, failed device checks and failed database registration. Only an authenticated user with all checks passing may return to the verified previous wallet.
5. Verify the selected key, database ownership, backup state, photo, sponsorship, DID history and monitor agree. Check that a missing DID record on a restored or uncertain wallet prompts before creation. Switch back using the saved backup and check retained certificates. Test partial OS restores, missing secure records and a rollback build retaining the v2 reader with replacement disabled.

### Identity file, trial and usability checks

Use the [transfer guide](recovery-implementation.md) with disposable wallets. Never capture words, file contents, QR codes, claims or identity keys in test evidence.

1. Transfer both ways between physical iOS and Android phones, first with a local card, then with an issuer-signed certificate and completed DID. Test a new folder, a read-only provider, cancellation, low space, a truncated copy and an offline provider. Confirm saved status requires a successful readback.
2. On an empty phone try wrong valid words, a different network, a changed file and a different trusted comparison phone. Check that the key stays uninstalled. Repeat with a matching file and words. Stop after key setup, restart and reopen the same file. Check without importing, then import. Verify the certificate details and confirm no duplicate issuance. A previously unknown issuer must have no chip assurance badge on Home, in Settings or in the certificate details.
3. Lock, force-quit and reboot before and after the database commit. Retry the identical file after each interruption. Confirm existing, deleted or pending records are never overwritten. Check an older file against newer records. Compare recovery progress to the actual contents. No service should appear verified from the file.
4. Verify the internal trial is inaccessible in a distribution build, including by direct link. In a separate trial build use two independent helper phones and a replacement device. Test each helper, decline, mismatched codes, wrong recipients, expiry, replay, loss of a helper key and re-enrollment. Check that the original wallet and backup status never change.
5. Run unaided tasks with large text, VoiceOver and TalkBack. Include participants with no available helpers. Record completion, elapsed time, assistance, abandonment, selection errors and attempted disclosure using anonymous counts. Ask participants to explain what the file, words, helpers and support can each recover. Repeat with consent after several months and after changing phones.
6. Leave a checked file after key setup, restart and verify that Home and Recovery offer to finish restoring the ID. Confirm that first-ID creation is unavailable. Try an expired comparison, explicitly skip the comparison, then repeat with a mismatch. A mismatch must remain blocked.
7. Import an earlier snapshot followed by a newer one. Repeat with a fresh export of identical records. Remove one field, proof or receipt at a time from disposable data. Verify review, repair and readback. Test conflicting fields, a removed certificate and changes after preview. Confirm no certificate or receipt changes on refusal. Verify the disclosed duplicate protections survive closing review.
8. Keep one issuer request unresolved while exporting another completed card. Verify the incomplete warning on both phones and that the destination never sends a duplicate request. Check that the original can resume. Confirm updated file status after a new certificate and verify the external copy still works after local deletion.
9. Restore with just the words. Open a file containing a prior ID, choose Done and restart. Check that the reminder survives, no certificates were installed and first-ID setup is blocked. Finish the import, then confirm the reminder clears.
10. Review a file with one removed and one missing certificate. Confirm the exclusion count, then restore the remaining records. Verify that only the eligible card returns and that a removed issuer card cannot trigger a duplicate request. Repeat with a removal between review and confirmation. A new review must be required.
11. Save a complete backup. Inspect an older file, a partial file and a re-export of identical records. Confirm that the last complete matching backup remains visible. Add a new card and check for **Update needed**.
12. Simulate a lost issuer response. Import an earlier ID file on another phone, check the partial copy and choose **Done**. Confirm that the same request pauses locally after restart and an unrelated document can proceed. Retry the original request after restarting the issuer. Verify one issuance and one usable signed result.
13. Repeat with an existing conflicting retry on the replacement. Verify that only a completed file with matching issuer, request and claims offers **Resolve request and restore**. Cancel, change the pending request, retry with stale review and interrupt confirmation. Confirm the original remains recoverable and a completed receipt cannot be replaced.
14. With an independent card installed, check another file containing only the matching signed ID and choose **Done**. Export a partial copy and restore it on a clean phone. Confirm the card is readable and first-ID creation stays blocked until the matching proof is imported.
15. Check a two-card file during setup and import a one-card subset. Verify the count, partial export and cancellation. Authenticate to finish with fewer cards. Verify that unresolved ID and issuer references survive, and import the other card later.
16. Transfer a newer file with removal history, re-export, then inspect an older copy on a third phone. Verify skipped removals, masked additions and the warning about older files. Test a removal-only file, a locally held conflict and a changed version header. Confirm no active card is deleted.

### Recovery contacts rehearsal

Use disposable data. The practice screens exchange public sample numbers by QR. They never handle a wallet key or authenticate a real recovery. They need no network, issuer or address book.

1. From Settings → Recovery → Recovery contacts, try it on one phone. Confirm that a wrong number blocks progress, unsafe choices explain how to retry and finishing leaves the backup status unchanged.
2. Start setup with another person. Record the sample number away from the phone and confirm it from paper. On a second phone, open Welcome → Restore or help → Help someone without creating a wallet. Decline once. A declined request must leave the owner unpaired.
3. Scan a new invitation, compare both screens in person, agree and scan the reply. After a scan error, “End practice” should return a helper to “Help someone”. Try an unrelated QR, a reply from an earlier request and an expired request. None should add a contact. Pair another phone and check that each works alone.
4. On an empty phone, open Try recovery contacts → I have a sample card. Enter the number and rehearse with either paired contact. A helper without that invitation should see a mismatch. Success must leave the phone without a wallet. On the original phone the same rehearsal updates the last practice date.
5. Remove a card under Help someone and repeat. That phone should no longer recognize the request. Resetting the owner’s practice plan is local only. Check both phones after relaunch.
6. On an empty phone, cancel out of I’ve lost everything and check that no wallet exists. With a wallet present this option should be hidden. After a phrase restore with no local DID state, check that certifier issuance pauses before creating a new DID.

### Task 10: passport to certificate

Needs a real passport with an NFC chip, the certifier running and reachable over HTTPS on a public hostname (`pnpm --filter certifier dev` behind a tunnel or host, funded wallet, real CSCA master list at `CSCA_PEM_PATH`), and the app pointed at it: Settings > Testing > Certifier (or the build's `EXPO_PUBLIC_CERTIFIER_URL` / `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` as the default). With a real passport, the tunnel must end TLS on your own machine (see the app README, Certifier). For the issuer check on the phone, EAS builds bundle the master list themselves; for a local build, put `masterList.pem` in `apps/mobile/assets/master-list/` before bundling (see `apps/mobile/README.md`, Master list). Never screenshot or share screens showing the passport data.

1. Home shows "Verify my passport". Tap it. The camera opens; allow access. Hold the photo page flat about 20 cm away: within a few seconds the app moves to "Read the chip" without any button press.
2. Cancel, start again, and tap "Enter details manually". Enter the passport number and dates as YYYY-MM-DD. A bad date (e.g. 2030-02-30) shows "Check the passport number…" and stays. Correct values continue to "Read the chip".
3. Tap "Start reading", hold the phone to the passport. Lift it away mid-read: the screen shows "The passport moved away from the phone" with "Try again", and trying again reads without rescanning.
4. Complete the read. "Passport read" shows the portrait and name. With the master list bundled it says the phone confirmed the issuing country; without it (rebuild with no `.pem`) the read still completes and says the phone couldn't establish who issued the passport.
5. Tap Continue. "Checking your passport" finishes and moves to "Your DID". On a testnet build the label "Test network — not a production did:bsv" is shown.
6. Turn the certifier off, go back to step 5 (Cancel, start again): verifying shows "We couldn't reach the verification service" with "Try again"; the app does not crash. Turn the certifier on and tap "Try again": it continues.
7. On "Your DID", while "Creating your DID…" is showing, force-quit the app. Relaunch, unlock, and run the flow again (scan, chip, verify). "Your DID" completes and shows a `did:bsv:…`; note it. Run the whole flow once more: the same DID is shown, with the same "Created" transaction (no second DID).
8. "Your DID" shows the DID and two links, "Created" and "Published". Each opens the transaction on test.whatsonchain.com (whatsonchain.com on a mainnet build) and the transaction exists.
9. Tap "Get my passport certificate". It ends with "Your passport certificate is in your wallet" and a serial number. The certifier log shows `sign.issued` with the same serial and DID. Tap Done: home is shown.
10. After Done (and after any Cancel), swiping back does not return to any passport screen with data on it, and nothing from the passport is in the app's files: in Xcode, Devices and Simulators > the app > Download Container, the container holds no image or text with passport data (the camera captures are deleted after each scan frame).
11. Complete a read so "Passport read" shows the portrait, then swipe up to the app switcher (backgrounding the app). The switcher shows Assert as a plain cover, not the portrait or name. Return to the app: "Passport read" is shown again, unchanged.

### Task 11: result, home and previews

Same setup as Task 10, after completing the flow once so a certificate exists. There is no automated device check for this; run these by hand.

1. Home lists "Passport certificate" with a short serial. Force-quit, relaunch, unlock: the entry is still listed.
2. Tap it. The screen shows your `did:bsv:…` (with "Test network — not a production did:bsv" on a testnet build), the "Created" and "Published" links, and the details you entered, labelled "Only you can read these details".
3. Below that are exactly five rows: three with a tick ("Chip signature verified by the certifier", "Issued by a country we recognise", "Data not altered since issue") and two with a dash ("Chip freshness not proven (no Active Authentication)", "Does not prove you are the passport's holder"). The dashed rows are muted, not hidden.
4. Back to home. Under "Coming later" are two dashed cards, Share with a business and National eID providers. Each opens a greyed sketch with a "Coming later" badge; nothing on the sketch responds to taps.
5. Nothing on these screens claims anonymity, unlinkability or zero-knowledge properties.

## TestFlight handoff (internal testers only)

The uploader builds and uploads under their own Apple Developer account. Internal testers only: no Beta App Review, so no review notes, demo account, privacy-policy URL or other review artefacts are needed. Do not add external testers or a public link.

### Apple and build setup

1. In the Apple Developer portal, the App ID's Capabilities list shows "NFC Tag Reading" enabled. Regenerate the provisioning profile afterwards.
2. The App ID from step 1 is `org.bsvblockchain.assert`, the `ASSERT_BUNDLE_ID` set in the `production` profile of `apps/mobile/eas.json`. Other profiles fall back to `org.bsvassociation.assert.dev`.
3. The passport reader (`bsv-blockchain/expo-nfc-passport-reader`) is public and installed as an HTTPS tarball pinned to a commit; builds need no access setup.
4. The EAS `preview` and `production` environments hold `MASTER_LIST_DEPLOY_KEY`, the read-only deploy key for the private `bsv-blockchain/identity-master-list`. The build hook clones ICAO's signed list from there at the pinned commit, verifies its signature against the reader's ICAO anchor and bundles the certificates; without the key the build fails (see `apps/mobile/README.md`, Master list). The certifier's `CSCA_PEM_PATH` must point to the same CSCA set, otherwise the phone and the certifier disagree on who the issuer is. Licensing of the ICAO list is unresolved, and redistribution is the project owner's call, not the uploader's.

5. Build-time environment (inlined into the JS bundle, so they must be set for the build itself, in the EAS environment or the shell for `--local`):

   | Var | Value |
   | --- | --- |
   | `EXPO_PUBLIC_CHAIN` | `test` (set in the `production` profile of `eas.json`) |
   | `EXPO_PUBLIC_CERTIFIER_URL` | Certifier reachable from testers' phones over HTTPS on a public hostname (hosted, or a tunnel). `@bsv/sdk` (`validateAcquireIssuanceCertificateArgs`) accepts only an `https://` URL with a public DNS hostname for certificate issuance: no `localhost`, IP or LAN address. A LAN `http://` URL fails at the certificate step. Real passport data through a third-party tunnel needs your sign-off first. Optional: testers can set their own under Settings > Testing > Certifier. |
   | `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` | The certifier's identity key (compressed public key, hex) |
   | `ASSERT_BUNDLE_ID` | Already set in `eas.json` `production` (step 2); set it here only for a different App ID |

6. Build (macOS with Xcode required; the `production` profile uses `ios.resourceClass: "m-medium"` for EAS cloud builds):

   ```sh
   cd apps/mobile
   eas build -p ios --profile production --local   # produces an .ipa; drop --local for an EAS cloud build
   eas submit -p ios                                # or upload the .ipa with Transporter
   ```

   This was not run during development (the dev machine is Windows, which cannot build iOS). The first build is the first test of this path.

7. In App Store Connect, add the build to an internal testing group only.

### Before each test session

Testers' phones need the certifier to be up. The builds point at it.

1. The certifier's storage: a testnet wallet-infra storage server ([bsv-blockchain/ts-stack](https://github.com/bsv-blockchain/ts-stack/tree/main/infra/wallet-infra), `BSV_NETWORK=test`) on `http://localhost:8098`, for the certifier's own wallet (`WALLET_STORAGE_URL`). The phones don't use it.
2. Certifier funded. The server wallet pays sponsor payments (1000 sats each) and the 1-sat revocation output of each certificate, so it needs testnet sats. It needs at least 1200 sats to run the end-to-end check below. Get a funding address with `pnpm --filter certifier fund:address`, send testnet coins there (a faucet, or any testnet wallet), then run `pnpm --filter certifier fund:sweep <address>` to internalize them.
3. Certifier running: `pnpm --filter certifier dev`, with `.env` set (`SERVER_PRIVATE_KEY`, `CSCA_PEM_PATH`, `WALLET_STORAGE_URL`, `CHAIN=test`). It exits at startup if storage is unreachable or the PEM is unparseable. Its identity key must equal the `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` baked into the build, or testers set it again under Settings > Testing > Certifier.
4. Run `services/certifier/scripts/e2e-testnet.ts` once before handing out builds (steps in its header; needs an HTTPS tunnel). It must finish with a certificate serial. It uses a synthetic CSCA, so it checks the server wallet, storage and the on-chain path, not the real master list. The real list is only exercised by a passport read on a device (Task 10 checks above).
5. Confirm the 50,000 sat UTC daily cap, one persistent sponsorship ledger per funding wallet and network, a single writer, restricted file access and a tested recovery process for outstanding reservations.

### Recovery acceptance checks on physical phones

Use disposable wallets and test credentials only. Repeat iPhone to Android, Android to iPhone and same-platform moves with a tester who has never seen the screens. Record task completion, time, help needed and incorrect expectations. Never record secrets, personal details, QR codes or file paths.

- [ ] Let the tester set up and check their words and save an identity file without coaching. Ask what the words alone restore. Confirm the quiz and full check have distinct labels.
- [ ] Enable automatic copies. Cancel the picker and reject the final unlock first. Confirm no writes. Then complete setup, add and remove cards, relaunch and verify separate encrypted files from a second device. Revoke folder access, simulate a full provider and check that the previous good file survives. Turn off copies and confirm changes no longer write files.
- [ ] Advance the test clock past 180 days, check the two reminders and confirm that the wrong words or a partial file cannot dismiss them. Repeat with large text, reduced motion and a screen reader.
- [ ] Kill the app after key installation. Resume, merge the records and check the card status online. Try offline, a different issuer, an older card and a lost pause response. Check that the guide never claims that another phone was locked.
- [ ] Use a local test issuer. Pause a card, request a replacement twice, verify from another authenticated wallet and complete the issuer review. Confirm the old serial stays blocked, including after an issuance retry. Try a mismatched holder, a missing registry, and a restored stale backup.
- [ ] Check that the pilot route rejects a distribution build, mainnet, an unset flag and a device without protected storage. In an opted-in development build try each helper separately, an unrelated helper, an expired request, a replay, backgrounding, a nonempty destination and forgetting a helper. Check the identity file independently.
- [ ] Before enabling real credentials, obtain independent review of the card format, approval and recovery flows, issuer operations, phone protections and handling of copied secrets. Record unresolved risks and test results.
