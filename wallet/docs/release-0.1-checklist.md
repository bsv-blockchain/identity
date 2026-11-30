# Release 0.1 checklist

## Device checks

Run on a physical iPhone with a device passcode and Face ID enrolled, using a development build (`apps/mobile/README.md`). `EXPO_PUBLIC_WALLET_STORAGE_URL` must point at the tunnelled local testnet storage.

### Task 9: wallet and recovery phrase gate

iOS keeps keychain items after the app is deleted, so "fresh install" here means a phone that never had the app with this bundle ID, or one where the `assert.*` keychain items were removed (for example by erasing the device, or by changing `ASSERT_BUNDLE_ID` for the build).

1. Fresh install, launch. The app opens the Welcome screen, not the home screen.
2. Tap "Create my wallet". One Face ID prompt appears ("Unlock your Assert wallet"); after it succeeds the app continues to "Your recovery phrase". Cancelling it shows an error and stays on Welcome.
3. The screen shows 24 numbered words and the line "If you lose this phone and this phrase, your DID can never be changed or revoked." Write the words down.
4. Tap "I've written it down". The check screen asks for 3 words by number. Swiping back from the left edge does nothing; "Show my phrase again" returns to the words with no prompt.
5. Enter one word wrong and tap Confirm. It says the words don't match and stays on the screen.
6. Enter the 3 correct words and tap Confirm. The home screen opens with no further prompt (the wallet was unlocked in step 2 for this session) and shows "Identity key: 02…/03…". Note the key. Swiping back from home does not return to any onboarding screen.
7. Force-quit and relaunch. One Face ID prompt appears before the identity key is shown. Cancel it: home shows an error, no new key is made (relaunch again and the key from step 6 still appears after unlocking).
8. Relaunch and unlock. The identity key is identical to step 6, and the Welcome screen is not shown.
9. Face ID re-enrol: Settings > Face ID & Passcode > Reset Face ID, enrol again. Relaunch, unlock with the new Face ID (or the passcode). The same wallet loads: the identity key is identical to step 6.
10. Passcode-only device (no Face ID enrolled, or Face ID turned off for the app): on a fresh install, "Create my wallet" asks for the device passcode, and setup completes through step 6. Relaunch asks for the passcode and shows the same identity key.
11. Unset `EXPO_PUBLIC_WALLET_STORAGE_URL`, rebuild the bundle, relaunch: the home screen shows "EXPO_PUBLIC_WALLET_STORAGE_URL is not set…" with no unlock prompt, and no request goes to any public storage host.

### Task 10: passport to certificate

Needs a real passport with an NFC chip, the certifier running on the LAN (`pnpm --filter certifier dev`, funded wallet, real CSCA master list at `CSCA_PEM_PATH`), and the build's `EXPO_PUBLIC_CERTIFIER_URL` / `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` set to it. For the issuer check on the phone, put `masterList.pem` in `apps/mobile/assets/master-list/` before bundling (see `apps/mobile/README.md`). Never screenshot or share screens showing the passport data.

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

### Task 11: result, home and previews

Same setup as Task 10, after completing the flow once so a certificate exists. There is no automated device check for this; run these by hand.

1. Home lists "Passport certificate" with a short serial. Force-quit, relaunch, unlock: the entry is still listed.
2. Tap it. The screen shows your `did:bsv:…` (with "Test network — not a production did:bsv" on a testnet build), the "Created" and "Published" links, and the details you entered, labelled "Only you can read these details".
3. Below that are exactly five rows: three with a tick ("Chip signature verified by Assert certifier", "Issued by a country we recognise", "Data not altered since issue") and two with a dash ("Chip freshness not proven (no Active Authentication)", "Does not prove you are the passport's holder"). The dashed rows are muted, not hidden.
4. Back to home. Under "Coming later" are three dashed cards: Share with a business, Recovery contacts, National eID providers. Each opens a greyed sketch with a "Coming later" badge; nothing on the sketch responds to taps.
5. Nothing on these screens claims anonymity, unlinkability or zero-knowledge properties.
