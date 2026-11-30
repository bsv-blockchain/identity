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
