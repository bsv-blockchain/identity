# Assert mobile (iOS, Expo SDK 57, development build)

Identity wallet shell. iOS only, development build only (`expo-dev-client`); Expo Go cannot load the NFC module.

## Versions

`expo ~57.0.10` (lockfile resolves 57.0.34), `react-native 0.86.2`, `react 19.2.3`. Metro picks up the pnpm workspace (`identity-core`) automatically in SDK 57; no `metro.config.js`.

## Dev build

Needs macOS with Xcode, CocoaPods, and a physical iPhone (NFC does not work in the simulator).

```sh
pnpm install                       # repo root
cd apps/mobile
npx expo prebuild -p ios --clean   # macOS/Linux only; Windows skips iOS generation
npx expo run:ios --device          # builds, installs, starts Metro (dev client)
```

`ios/` and `android/` are generated and gitignored.

## Private repo access

`expo-nfc-passport-reader` is a private GitHub repo (`bsv-blockchain/expo-nfc-passport-reader`). Installing needs git access to it (`gh auth login` with an account in the org, or an SSH key). pnpm rewrites it to `git+ssh`, so the SSH key must work. Because it is a git dependency with a `prepare` script, `pnpm-workspace.yaml` lists it under `allowBuilds`.

### Reader pin deviation

The spec pins `14e4966`, which does not exist in that repo. `f5f3aea` (current `main` HEAD when this was set up) is used instead.

### Master list

The CSCA master list is not committed. Put it in `assets/master-list/` (`*.pem` / `*.ml` are gitignored).

## Config

Build-time (read by `app.config.ts`):

| Var | Default |
| --- | --- |
| `ASSERT_BUNDLE_ID` | `org.bsvassociation.assert.dev` |

Runtime (`EXPO_PUBLIC_*`, inlined by Metro):

| Var | Meaning |
| --- | --- |
| `EXPO_PUBLIC_CHAIN` | `test` (default) or `main` |
| `EXPO_PUBLIC_WALLET_STORAGE_URL` | HTTPS tunnel to local wallet-infra storage (port 8098). wallet-toolbox `StorageClient` only allows plain http for localhost, so a phone on the LAN needs https (e.g. a tunnel). |
| `EXPO_PUBLIC_CERTIFIER_URL` | Certifier base URL. Plain `http://<lan-ip>:<port>` works in dev builds: `NSAllowsLocalNetworking` is set in Info.plist. |
| `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` | Certifier compressed public key (hex) |

## NFC config

The `expo-nfc-passport-reader` config plugin writes `NFCReaderUsageDescription`, the ISO 7816 select identifiers (including `A0000002471001`, the eMRTD applet) and the `com.apple.developer.nfc.readersession.formats` entitlement.

## TestFlight handoff

1. Set `ASSERT_BUNDLE_ID` to the real bundle ID for the build.
2. Enable the "NFC Tag Reading" capability on that App ID in the Apple Developer portal, and regenerate the provisioning profile.
3. `eas build -p ios --profile production` (only `development` is configured with a dev client).

## Scripts

`pnpm typecheck`, `pnpm lint` (`expo lint`), `pnpm test` (placeholder; logic and tests live in `identity-core`).
