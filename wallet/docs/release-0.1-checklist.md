# Release 0.1 checklist

## Device checks

Run on a physical iPhone with a device passcode and Face ID enrolled, using a development build (`apps/mobile/README.md`). `EXPO_PUBLIC_WALLET_STORAGE_URL` must point at the tunnelled local testnet storage.

### Task 9: wallet and recovery phrase gate

iOS keeps keychain items after the app is deleted, so "fresh install" here means a phone that never had the app with this bundle ID, or one where the `assert.*` keychain items were removed (for example by erasing the device, or by changing `ASSERT_BUNDLE_ID` for the build).

1. Fresh install, launch. The app opens the Welcome screen, not the home screen.
2. Tap "Create my wallet". It continues to "Your recovery phrase" with no Face ID prompt.
3. The screen shows 24 numbered words and the line "If you lose this phone and this phrase, your DID can never be changed or revoked." Write the words down.
4. Tap "I've written it down". The check screen asks for 3 words by number.
5. Enter one word wrong and tap Confirm. It says the words don't match and stays on the screen.
6. Enter the 3 correct words and tap Confirm. The home screen opens, prompts for Face ID once, and shows "Identity key: 02…/03…". Note the key.
7. Force-quit and relaunch. Face ID is asked for before the identity key appears. Cancelling Face ID shows an error and does not create a new key.
8. After Face ID succeeds, the identity key is identical to step 6, and the Welcome screen is not shown.
9. Unset `EXPO_PUBLIC_WALLET_STORAGE_URL`, rebuild the bundle, relaunch: the home screen shows "EXPO_PUBLIC_WALLET_STORAGE_URL is not set…" and no request goes to any public storage host.
