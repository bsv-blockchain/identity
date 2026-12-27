# Release 0.1 checklist

## Device checks

Run on a physical iPhone with a device passcode and Face ID enrolled, using a development build (`apps/mobile/README.md`). The wallet's data stays on the phone in every mode; Task 10 (certifier mode) needs only the certifier (below).

### Task 9: wallet and recovery phrase gate

iOS keeps keychain items after the app is deleted, so "fresh install" here means a phone that never had the app with this bundle ID, or one where the `assert.*` keychain items were removed (for example by erasing the device, or by changing `ASSERT_BUNDLE_ID` for the build).

1. Fresh install, launch. The app opens the Welcome screen, not the home screen.
2. Tap "Create my wallet". The app continues to "Your recovery phrase" (on Android after one "Protect your wallet key" prompt; iOS needs no prompt to make a new key). Cancelling the Android prompt shows an error and creates nothing.
3. The screen shows 24 numbered words and the line "If you lose this phone and this phrase, your DID can never be changed or revoked." Write the words down.
4. Tap "I've written it down". The check screen asks for 3 words by number. Swiping back from the left edge does nothing; "Show my phrase again" returns to the words with no prompt.
5. Enter one word wrong and tap Confirm. It says the words don't match and stays on the screen.
6. Enter the 3 correct words and tap Confirm. The home screen opens with no further prompt (the wallet was unlocked in step 2 for this session) and shows "Identity key: 02…/03…". Note the key. Swiping back from home does not return to any onboarding screen.
7. Force-quit and relaunch. One Face ID prompt appears before the identity key is shown. Cancel it: home shows an error, no new key is made (relaunch again and the key from step 6 still appears after unlocking).
8. Relaunch and unlock. The identity key is identical to step 6, and the Welcome screen is not shown.
9. Face ID re-enrol: Settings > Face ID & Passcode > Reset Face ID, enrol again. Relaunch, unlock with the new Face ID (or the passcode). The same wallet loads: the identity key is identical to step 6.
10. Passcode-only device (no Face ID enrolled, or Face ID turned off for the app): on a fresh install, "Create my wallet" asks for the device passcode, and setup completes through step 6. Relaunch asks for the passcode and shows the same identity key.
11. Settings > Testing has no Wallet storage row. Through setup and the whole Task 10 flow no request goes to any wallet storage host (only the certifier, the chain services and the header service).
12. Over a build that had a storage server chosen under Wallet storage: the wallet opens on the phone with the same identity key; certificates kept on that server no longer show.
13. Settings > Testing > Certifier > My certifier with your certifier's tunnel URL: Save shows its identity key, matching the certifier's `server.started` log line. With the certifier stopped, Save says no certifier answered and nothing changes. With `https://localhost` or an IP address, it refuses before any request.
14. Restore on a fresh install: Welcome → Restore or help → My 24 words. A misspelled word says "Check the words…" without repeating any word. Compare the masked key with Settings → Move to a new phone on the original phone before confirming. The words restore the wallet key. They do not transfer the original phone’s certificates.
15. Replace (dev build, with a wallet set up: open `assert://restore`): enter a different phrase. It asks "Replace the wallet on this phone?", then a Face ID / passcode check, then opens the other wallet. Restoring the first phrase the same way shows its certificates again when its data was on this phone.
16. Lost key: on iOS, remove the passcode (iOS deletes the wallet key) and set it again, or on Android remove the screen lock. Relaunch: the app opens "Restore your wallet" with "Your wallet key can't be unlocked on this phone any more", never a new wallet. The phrase brings the same identity key back; "Delete everything instead" removes the wallet and returns to Welcome.
17. Settings > Recovery phrase asks Face ID / passcode every time it is opened, also right after unlocking. Delete everything asks once more and removes the wallet; Settings > Testing values stay.

### Recovery contacts rehearsal

Use disposable data. The practice screens exchange public sample numbers by QR. They never handle a wallet key or authenticate a real recovery. They need no network, issuer or address book.

1. From Settings → Recovery contacts, try it on one phone. Confirm that a wrong number blocks progress, unsafe choices explain how to retry and finishing leaves the backup status unchanged.
2. Start setup with another person. Record the sample number away from the phone and confirm it from paper. On a second phone, open Welcome → Restore or help → Help someone without creating a wallet. Decline once. A declined request must leave the owner unpaired.
3. Scan a new invitation, compare both screens in person, agree and scan the reply. Try an unrelated QR, a reply from an earlier request and an expired request. None should add a contact. Pair another phone and check that each works alone.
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
5. Daily sponsor cap is 50 000 sats per UTC day; the certifier pays each identity key and each SOD once per process run, so a restart resets that memory.
