# Assert mobile (iOS, Expo SDK 57, development build)

Identity wallet shell. iOS only, development build only (`expo-dev-client`); Expo Go cannot load the NFC module.

## Versions

Exact pins: `expo 57.0.34`, `react-native 0.86.3`, `react 19.2.3`. These are what Expo SDK 57.0.34 expects (`npx expo install --check` reports clean). The plan's literal `react-native 0.86.2` is superseded: a patch mismatch with Expo is worse than drifting from the reader example's RN patch. Metro picks up the pnpm workspace (`identity-core`) automatically in SDK 57. `metro.config.js` only adds `.pem` to the asset types (for the master list below).

## Theme and font

`src/theme/tokens.ts` holds the DESIGN.md colours as hex (React Native does not reliably parse `oklch()`), converted with `src/theme/oklch.ts` (OKLab to linear sRGB to gamma, clamped); the original oklch value is in a comment beside each token and a test re-derives them. Because of gamut clamping the hex differs slightly from the approximate hex noted in DESIGN.md (e.g. primary `#0644ff` vs `#003FFF`).

`assets/fonts/Chillax-Variable.ttf` was produced from the prototype's woff2 with `python -m fontTools.ttLib.woff2 decompress` (fonttools + brotli), since iOS cannot load woff2. It is loaded at runtime with `useFonts` in `src/app/_layout.tsx` under the name `Chillax`.

## Tablets

Phones stay portrait; tablets turn (iPad: `supportsTablet` and `UISupportedInterfaceOrientations~ipad` in `app.config.ts`, with Split View and Stage Manager left on; Android: `plugins/withTabletOrientation.js`, which leaves orientation open in the manifest and locks it in `MainActivity` only when the device's shorter edge is under 600 dp). Layout follows the window's width, never the device (`src/components/layout.ts`, after the BSV Wallet app): `Page` caps its header, content and footer to a centred 560 column, so every screen reads as a column on a tablet and is unchanged on a phone; the introduction uses 760, with each illustration beside its text on short wide windows; sheets keep 640; the tab bar centres its tabs. The camera's middle stays full width.

## Type scale

Text uses seven named sizes from `tailwind.config.js`, each with its line height: `text-display` 28/34 (screen titles), `text-title` 22/28, `text-headline` 17/24, `text-body` 16/24, `text-callout` 14/20, `text-footnote` 13/19 and `text-caption` 12/16, the smallest. Use these named sizes for all copy. Text that wraps carries `textBreakStrategy="balanced"` (balanced lines on Android; iOS has no equivalent).

## Styling (NativeWind)

New and ported screens use NativeWind 4.2.7 (Tailwind v3.4; community-maintained, not an official Tailwind or Expo package) so the prototype's class strings carry over. `tailwind.config.js` names the prototype's shadcn colours (`bg-secondary`, `text-muted-foreground`, `bg-bolt`, `bg-positive`, ...); `global.css` holds their values as rgb triples, converted from `prototype/app/globals.css` (oklch) with `src/theme/oklch.ts`, light and dark. Web-only classes have no effect on native: `animate-in`/`fill-mode-*`, `backdrop-blur`, masks, keyframes (use Reanimated). Android quirks met so far: an absolutely positioned `Image` needs explicit width and height (it is not sized from `%` + `aspectRatio`), and a scrollable `ScrollView` needs `overScrollMode="never"` or it draws a grey overscroll tint. Lucide icons take a `className` once registered with `cssInterop` (`src/components/welcome/icons.ts`). Older screens still use `src/components/ui.tsx` and `src/theme/tokens.ts`.

## First run

`(onboarding)/welcome` has four illustrated screens. Each keeps one explanation visible and opens optional details in a sheet. The illustrations in `src/components/welcome/slides.tsx` use Reanimated and SVG, with static artwork for reduced motion. **Create my wallet** and **Skip to wallet setup** open `(onboarding)/create-wallet`. **Restore or help** and **Restore my wallet** open recovery. Replaying the introduction in Settings always returns to Settings. The tests in `welcome.test.ts` check the wording about passport verification and backup.

## Wallet patterns from national eID apps

Home gives priority to interrupted restores and pending setup. Otherwise a new wallet shows an example, then a single next action. When there are cards, select one in the stack to inspect it. The badge explains the check. Home and Settings honour the device’s privacy preference. It masks identifying details on those two screens only. A failed read has a retry path, and unreadable cards never turn into examples.

## Try first, back up later

The app opens as soon as the phone has a wallet. A passed quiz or restored key enables scanning. Recovery distinguishes that gate from a full check of the written words. File creation and a later successful open have separate dates. Practice compares the file with the installed wallet in preview mode without installing cards, recording a recovery intent or registering new request guards. A matching copy updates the check date. This is a local rehearsal, not a transfer to a second device. Keep the old phone until the new one works.

## Use a card

The age example uses fictional answers and makes no presentation request. With the same configured issuer on both devices, one wallet can request a one-time status check. See [the issuer protocol and limitations](../../services/certifier/README.md#one-time-card-status-checks). Review the requesting phone’s code in person. Confirming requires a fresh unlock. Each request is independent and there are no standing permissions.

The last 20 decisions saved in this wallet include the time, outcome and first eight characters of the live request ID. Clearing local history does not retract a result. An interrupted or unacknowledged operation may have reached the service even if no receipt was saved.

The backup flow is `src/app/(main)/backup/`, presented as a modal: what to have ready, the words six at a time behind press-and-hold (grey bars until then, a fresh device check first), then three questions, each the right word and two BIP-39 decoys (`src/backup/quiz.ts`). The words are held in memory for the flow only and dropped when it closes. `useBackedUp()` and `useBackupStatus()` in `src/platform/backupGate.ts` keep home and Settings current.

## Tabs and Settings

After onboarding the app has two tabs (`src/app/(main)/(tabs)/`): Identity (home) and Settings, the prototype's bar with only the tabs 0.1 can fill. The passport flow, certificate, recovery phrase and replayed intro screens sit in the `(main)` stack above the tabs, so none of them has a tab bar under it. Settings has the recovery phrase (unlocks first; covered in the app switcher), the identity key with copy (`expo-clipboard`), Appearance (System / Light / Dark, saved as `assert.appearance` and applied through React Native's `Appearance`, which NativeWind follows), Replay the introduction, and Delete everything (`deleteWalletFromDevice()`: unlocks, then removes the DID state, backup flag, pending payment, the local wallet database, the key marker and, last, the root key). Settings > Restore from a recovery phrase brings a wallet back from its 24 words (see Wallet, Restore); certificates live in the wallet database on this phone and are not brought back by the phrase.

Android: do not put `overflow-hidden` on a rounded view. With NativeWind it hid every child of the identity card; round SVG backgrounds with `rx` instead.

## Certificate issuer (testing and dev phase)

Settings > Testing > Certificate issuer picks who signs the passport certificate (`src/issuer/mode.ts`, stored as `assert.issuerMode`, default self-signed):

- **Self-signed**: after the chip read, `flow/self-signed` signs the certificate with the wallet's own key (`issueSelfSignedPassportCertificate` in identity-core, `acquireCertificate` with `direct`) and the DID is a local `did:key` for the DID subject key, not on chain. Nothing goes to a verification service and no sats are spent. The certificate's fields say `tier: '0'`, `paResult: 'self-signed'`, and its certifier is the holder's own identity key; the app shows it as Self-signed, never as Level 3.
- **Certifier**: the usual verify, `did:bsv` and certificate steps. Only selectable when a certifier is set (below) and `GET <url>/health` answers `{ ok: true }` (checked whenever Settings is shown, and again when a flow starts). Otherwise the toggle is locked on self-signed and "Why?" says which it is.

## Certifier (testing and dev phase)

Settings > Testing > Certifier sets which certifier the Certifier mode uses (`src/issuer/certifierChoice.ts`, stored as `assert.certifier`): none, or one the tester runs themselves (`services/certifier`), so each tester's passport goes only to their own server. With nothing set, the build's `EXPO_PUBLIC_CERTIFIER_URL` and `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` are the default, if both are set and valid.

Saving reads the certifier's identity key from `GET <url>/health` and shows it in full, to check against the key the certifier logs at startup (`server.started`). The URL must be https on a public hostname (the `@bsv/sdk` issuance rule), so a certifier on your own machine needs a tunnel. With a real passport, use one that ends TLS on your machine (for example Tailscale Funnel, or your own domain and certificate): a quick `cloudflared` tunnel decrypts traffic at Cloudflare, and BRC-103 signs the requests but does not encrypt them, so the passport data in `/verify` would pass through in plaintext. Fine for the synthetic test passports, not for a real one. A real passport also needs the certifier to trust the real CSCA master list (`CSCA_PEM_PATH`, see Master list below), not the test CSCA.

Every certifier key used is kept (`assert.knownCertifiers`), so certificates from an earlier certifier still list after switching. A TestFlight build without a certifier works self-signed until the tester sets one.

## Wallet storage

All of the wallet's data is on the phone: an expo-sqlite database, SQLCipher-encrypted, `assert-wallet-<chain>-<hash>.db` (see Key and data protection; `src/storage/local.ts`, storage in `src/storage/sqlite/`, vendored from bsv-wallet, see its README). That covers the certificates and, in certifier mode, the coins and transactions of the DID step. Certificates are lost if the app is removed: the recovery phrase brings back the key, not them.

wallet-toolbox's `Monitor` runs on the phone while the wallet is open (`src/platform/monitor.ts`, after bsv-wallet's `core/walletMonitor.ts`). It broadcasts what is waiting, fetches merkle proofs, fails abandoned transactions so their inputs come back, and follows reorgs, as a wallet-infra server would. Its header poll is slowed to once a minute (the toolbox's polls every 5 seconds); its audit of proven transactions covers only the last 100 eligible heights, at most every 10 minutes (the toolbox's walks from genesis, one Chaintracks request per height); the action-batch cleanup is left out (this storage has no batches). Development builds log each task to the console as `[monitor]`.

There is no storage-server option: the app never sends wallet data to a server. A choice saved by an earlier build (`assert.walletStorage`) is ignored; certificates kept on that server stay there and no longer show.

## Dev build

Needs macOS with Xcode, CocoaPods, and a physical iPhone (NFC does not work in the simulator).

```sh
pnpm install                       # repo root
cd apps/mobile
npx expo prebuild -p ios --clean   # macOS/Linux only; Windows skips iOS generation
npx expo run:ios --device          # builds, installs, starts Metro (dev client)
```

`ios/` and `android/` are generated and gitignored.

## Android emulator (local build, Windows)

For testing the DID and certificate flow and the UI without a Mac or a phone. NFC and the camera scan are untested on Android; on an emulator use the dev test passports (below).

Needs the Android SDK (build-tools 35+, NDK 27.1), an AVD, and JDK 17. Gradle rejects the newer system Java, so use Android Studio's bundled one. The workspace uses pnpm's hoisted layout (`nodeLinker: hoisted`); the isolated layout puts native build paths past the Windows 260-character limit (ninja: `manifest 'build.ninja' still dirty after 100 tries`).

```sh
export JAVA_HOME="/c/Program Files/Android/Android Studio/jbr"
cd apps/mobile
npx expo prebuild -p android --clean
cd android && ./gradlew assembleDebug -PreactNativeArchitectures=x86_64 && cd ..
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb reverse tcp:8081 tcp:8081 && adb reverse tcp:8080 tcp:8080
npx expo start --dev-client
```

`adb reverse` makes Metro `localhost` on the emulator; debug builds allow cleartext. `EXPO_PUBLIC_CERTIFIER_URL` must be an HTTPS tunnel to the certifier (see Config); `EXPO_PUBLIC_*` is inlined at bundle time, so restart Metro with `--clear` after changing it. The emulator needs a screen lock (Settings > Security) or the wallet unlock fails. `android.package` is `org.bsvassociation.assertid.dev` (`ASSERT_ANDROID_PACKAGE`): `assert` is a Java keyword, so the iOS bundle id can't be reused.

### Dev test passports

In dev bundles (`__DEV__`) "Scan a document" on home opens a picker of synthetic Utopia passports (`src/dev/testPassports.json`) instead of the camera. Picking one skips the scan and chip read and goes straight to "Passport read", then through the certifier, DID and certificate steps as usual. Release bundles drop the picker and open the camera. The certifier accepts these only when it trusts their test CSCA: start it with `CSCA_PEM_PATH=./test-passports/csca.pem` (CHAIN=test only; see the certifier README). Sponsorship reservations survive restart. Use a fresh synthetic document and holder for a separate funded test.

## Private repo access

`expo-nfc-passport-reader` comes from the public GitHub repo `bsv-blockchain/expo-nfc-passport-reader`, pinned to a commit and fetched as an HTTPS tarball (no git or SSH access needed). Because it has a `prepare` script, `pnpm-workspace.yaml` lists it under `allowBuilds`.

### Reader pin deviation

The spec pins `14e4966`, which does not exist in that repo. `f5f3aea` (current `main` HEAD when this was set up) is used instead.

### Master list

The CSCA master list is not committed (ICAO PKD terms; `*.pem` / `*.ml` are gitignored). To get the on-phone issuer check, build it as `masterList.pem` with the reader's `scripts/build-master-list.md` (in `node_modules/expo-nfc-passport-reader`: verify the ICAO `.ml` with `openssl cms -verify … -CAfile ios/assets/icaoMasterListAnchor.pem`, then `python3 scripts/extract-certs.py`), and copy it to `assets/master-list/masterList.pem` before bundling (or run the build hook with `MASTER_LIST_DEPLOY_KEY` set, below). The same PEM can serve as the certifier's `CSCA_PEM_PATH`.

EAS builds get ICAO's signed list (`.ml`) from the private repo `bsv-blockchain/identity-master-list`, at the commit pinned in `scripts/bundle-master-list.mjs` (`LIST_COMMIT`). EAS file variables are capped at 4 KiB, and the list is about 1 MB. The `eas-build-post-install` hook (`scripts/bundle-master-list.mjs`):

- clones that repo over SSH with a read-only deploy key, the EAS variable `MASTER_LIST_DEPLOY_KEY` (secret, in the `preview` and `production` environments), trusting only GitHub's published host key, and deletes its copy of the key after the clone;
- verifies ICAO's signature against the anchor the reader itself uses (`icaoMasterListAnchor.pem`, the UN CSCA), with `pkijs`, and checks the content type is a CSCA master list;
- writes only the certificates from the verified content to `assets/master-list/masterList.pem`, logging the certificate and country count.

Trust in the bundled list rests on ICAO's signature, not on who can push to the list repo. The phone gets the certificates as a PEM, so the list keeps working after ICAO's list signer certificate expires; a build does not, so the list repo needs a newer `.ml` before then (the current one's signer expires on 22 June 2027). Every build profile but `development` fails without the key. To move to a newer list: add it to the list repo (its README has the steps), then change `LIST_COMMIT` here in a reviewed PR.

There is no refresh after install yet: a newer list ships with a new build. A runtime refresh waits for a decision on where to host ICAO's list, and is to be built on the authenticated manifest in the passport-reading spec ("Trust-root currency"), not on certificate counts.

`src/flow/masterList.ts` passes the bundled list's path as `masterListPath` to `readPassport`. The `require` is optional (inside `try`, which Metro allows), so a build without the file still bundles: the read then runs without `masterListPath` and the "Passport read" screen says the phone couldn't establish the issuer. The certifier does its own check either way.

### Face check (dev and preview builds only)

An opt-in liveness check and face comparison, entirely on the phone, ported from the reader's example app (`src/face/`, MIT; see `example/README.md` there for what it does and does not prove). It is off in production builds until its match bands are calibrated on consented pairs: `faceCheckEnabled()` in `src/config.ts` is on for `__DEV__` and for builds with `EXPO_PUBLIC_FACE_CHECK=1` (the `preview` profile in `eas.json`).

- **Where:** "Check it's you (optional)" on "Passport read" (against the chip photo just read; the result is kept once the certificate is issued, `src/flow/keepWithCertificate.ts`), and "Check it's you" under Biometric verification on the document screen (against the card photo). Both open `src/app/(main)/flow/face-check.tsx`. Both need a photo, so they show only when the holder chose to keep the passport photo; the check never makes a scan read the photo by itself. If the check ever becomes required, only the first counts.
- **What is kept:** the outcome only (liveness passed; match, no match or inconclusive; the score; which photo; the date), sealed per certificate like the card photo (`src/face/faceCheckStore.ts` on `src/identity/sealedRecord.ts`). The selfie and the aligned crops are deleted once compared. Removed with the card photo: by turning the photo off in Settings (`turnPhotoOff`), by Delete everything and by replacing the wallet. It changes no level or verdict (passport-reading spec, "Biometric demonstration stays a demonstration").
- **Model:** OpenCV Zoo's SFace (`face_recognition_sface_2021dec.onnx`, 38MB, Apache 2.0), gitignored in `assets/models/`. `scripts/fetch-face-model.mjs` fetches it from Git LFS media and checks its size and sha256; it runs in the EAS build hook for development and preview builds and skips production. For a local dev build run `node scripts/fetch-face-model.mjs` once.
- **Native:** `@react-native-ml-kit/face-detection` (Google ML Kit, not open source), `onnxruntime-react-native` (patched for Gradle 9: `wallet/patches/`), `expo-image-manipulator`, `jpeg-js`. They are linked into every build, production included; only the model and the entry points are left out there.
- **iOS onnxruntime pod:** every trunk `onnxruntime-c` podspec downloads from `download.onnxruntime.ai`, whose certificate doesn't match the host, so `pod install` fails (microsoft/onnxruntime#34408). The config plugin `plugins/withOnnxruntimeLocalPod.js` builds the pod in `vendor/onnxruntime-c` (gitignored) during iOS prebuild, from Microsoft's `Microsoft.ML.OnnxRuntime` 1.24.3 NuGet package after checking its size and the SHA-512 nuget.org publishes (`plugins/onnxruntimePod.mjs`), and points the Podfile at it. Prebuild runs before `pod install` on EAS and locally; it downloads only when the pod for that version isn't there yet. The NuGet xcframework is a separate build from the pod archive, with the same version and headers. When changing the version, check the package's Microsoft signature once (`dotnet nuget verify`) before pinning its hash. Remove both files once the host is fixed.

## Config

Build-time (read by `app.config.ts`):

| Var | Default |
| --- | --- |
| `ASSERT_BUNDLE_ID` | `org.bsvassociation.assert.dev` |
| `ASSERT_ANDROID_PACKAGE` | `org.bsvassociation.assertid.dev` |

Runtime (`EXPO_PUBLIC_*`, inlined by Metro):

| Var | Meaning |
| --- | --- |
| `EXPO_PUBLIC_CHAIN` | `test` (default) or `main` |
| `EXPO_PUBLIC_CERTIFIER_URL` | Optional (with the identity key below): the default for Settings > Certifier; without both, no certifier is set until the tester sets one. Certifier base URL. Must be HTTPS on a public hostname: `@bsv/sdk` (`validateAcquireIssuanceCertificateArgs`) accepts only an `https://` URL with a public DNS hostname for certificate issuance: no `localhost`, IP or LAN address. Verify would work over http, but the certificate step fails before sending (`WERR_INVALID_PARAMETER`). For a local certifier use a tunnel, e.g. `cloudflared tunnel --url http://localhost:8080` (traffic then passes through Cloudflare: synthetic test passports only). |
| `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` | Optional, with the URL above. Certifier compressed public key (hex) |
| `EXPO_PUBLIC_FACE_CHECK` | `1` turns on the opt-in face check outside dev builds (set for the `preview` profile in `eas.json`). Leave unset in production. |

## NFC config

The `expo-nfc-passport-reader` config plugin writes `NFCReaderUsageDescription`, the ISO 7816 select identifiers (including `A0000002471001`, the eMRTD applet) and the `com.apple.developer.nfc.readersession.formats` entitlement.

## TestFlight handoff

`EXPO_PUBLIC_*` values are inlined into the JS bundle at build time, so they must be set for the build itself: in the EAS environment (or the shell, for `eas build --local`). `ASSERT_BUNDLE_ID` is `org.bsvblockchain.assert` in the `production` profile of `eas.json`; other profiles fall back to the dev id. Optional: `EXPO_PUBLIC_CERTIFIER_URL` with `EXPO_PUBLIC_CERTIFIER_IDENTITY_KEY` (leave both unset for a self-signed-only build). `EXPO_PUBLIC_CHAIN` defaults to `test` in the `production` profile.

1. Set the optional variables above.
2. Enable the "NFC Tag Reading" capability on that App ID in the Apple Developer portal, and regenerate the provisioning profile.
3. `eas build -p ios --profile production` (only `development` is configured with a dev client; `production` sets `ios.resourceClass: "m-medium"`).

The full uploader checklist (master list, certifier and storage prep) is in `docs/release-0.1-checklist.md`.

### EAS builds

`.eas/workflows/release.yml` (EAS Workflows, after bsv-ticker's) builds an Android APK for testers (`preview` profile) and an iOS store build, submitted to TestFlight (`production`), on every push to `main` that touches `wallet/`. Android is not submitted: there is no Google Play app. Lint, types and tests run on the pull request instead (`.github/workflows/wallet-check.yml`). It needs:

- the identity repo linked to the EAS project `@bsvb/assert-identity` (done);
- `ASSERT_ANDROID_PACKAGE` in the `preview` environment, plus the optional storage and certifier variables above;
- for TestFlight: the App Store Connect app for `org.bsvblockchain.assert` (`ascAppId` in `eas.json` `submit.production.ios`), and the team API key's `.p8` as the secret `ASC_API_KEY_P8` in the EAS `production` environment (both done; `scripts/set-asc-api-key.sh path/to/AuthKey_<KEYID>.p8` sets or replaces the key and writes its id to `ascApiKeyId`). `scripts/prepare-submit-credentials.mjs` writes it to the ignored `.eas/credentials/AuthKey.p8` before submitting. The team and issuer ids are the BSV Apple team's, as in bsv-ticker and bsv-wallet; change them if this app goes elsewhere.

Run it by hand with `npx eas-cli@latest workflow:run .eas/workflows/release.yml`, or build one platform with `eas build --profile preview --platform android`.

`NSAllowsLocalNetworking` stays on in every profile in 0.1. The certifier can't use it (the SDK requires HTTPS on a public hostname for issuance), so it only matters for LAN http to other dev services; remove it once nothing needs that.

## Scripts

`pnpm typecheck`, `pnpm lint` (`expo lint`), `pnpm test` (vitest; theme tests here, domain logic and its tests live in `identity-core`).

## Passport flow

Presentation, after published patterns from identity-verification apps (Incode's NFC flow, Microblink's capture guidance, the UK Home Office scan-chip pattern and GOV.UK ID Check), all on this phone: a step indicator (Scan, Chip, Certificate; `components/flow/FlowSteps.tsx`); a scan intro with what to have ready, the chip symbol to look for and the camera permission asked after saying why; a dark capture screen with the instruction over the image, a band marking where the code lines go, a torch, green corners, a haptic on lock, and "Having trouble?" (tips, manual entry) after 20 seconds; on the chip screen an animated picture of where to hold the phone (top edge on iPhone, middle of the back on Android; `HoldPhoneArt.tsx`), the tips again after every failure, cause-specific help (`src/flow/chipHelp.ts`), "Reading the chip" once Android reports the chip found, and on Android an NFC check with a button to its settings. No progress percentage: the reader reports none, and a made-up one would mislead. Face check scores are shown as a detail line.

`src/app/(main)/flow/`: `scan` (expo-camera + ML Kit OCR + the reader's `findMrz`, looping until the MRZ check digits verify; each capture is deleted after OCR) or `manual-entry` → `chip` (`readPassport` with the bacKey; reader errors via `readerErrorMessage`, a chip retry keeps the bacKey) → `verifying` (`verifyPassport` over BRC-103, then `acceptSponsorPayment`) → `did` (`createDid`, resumable; WhatsOnChain links per `EXPO_PUBLIC_CHAIN`) → `certificate` (`resumePassportCertificate`). The screens sit in the `(main)` group, so the backup gate applies.

The raw passport read stays in memory in `src/flow/useFlowStore.ts`. Done, Cancel and returning Home clear it. The issuer receives the signed security object, MRZ and claims for verification. The claims use the names from the MRZ because the reader’s DG11 names may use a different form. The optional card portrait is stored separately after issuance, sealed to the certificate serial. Turning off Passport photo removes it.

For certifier issuance, SQLCipher temporarily holds the BRC-53 client nonce, encrypted certificate fields and wrapped field keys so a retry can send the same request. The record key includes a digest bound to the document, holder, DID and certifier. No raw MRZ or security object is stored in this record. An interrupted or abandoned request can remain until completed or wallet data is deleted. After successful import, the retry record holds only the serial and an encrypted-field digest. The signed certificate lives in the wallet. See [the recovery comparison](../../docs/recovery-comparison.md) and [certifier deployment](../../services/certifier/README.md#certificate-retries).

## Wallet

`src/platform/wallet.ts` builds the embedded wallet (`@bsv/wallet-toolbox-mobile`) from a 32-byte root key; the 24-word recovery phrase is that key as BIP-39 entropy. Only the create screen and restore make a key; `loadWallet()` never does. The only polyfill is `crypto.getRandomValues` (from `expo-crypto`, `src/platform/polyfills.ts`), which `@bsv/sdk` needs for key generation and auth nonces. Device checks are in `docs/release-0.1-checklist.md`.

### Key and data protection

After bsv-wallet's secrets scheme (`packages/expo-wallet-toolbox/core/services/secrets`):

- **KEK**: 32 random bytes held by `modules/assert-keystore` (a local Expo module) behind the phone's own user check, enforced by the Secure Enclave / Android Keystore: biometric **or** device PIN/passcode. iOS: keychain item with `.userPresence` (survives re-enrolling Face ID). Android 11+: Keystore key with biometric-strong or device credential, not invalidated by new fingerprints. Every read asks the OS afresh.
- **Envelope**. A device-protected key encrypts the wallet root. A separate key derived from the root seals DID progress and pending sponsorship. Older records sealed under the device key are migrated on a successful read. Unreadable records are preserved and surface an error. Showing the words, checking a backup and deleting the wallet each require a fresh device check.
- **Database**: the local wallet database is SQLCipher (`expo-sqlite` `useSQLCipher`), one file per wallet key (`assert-wallet-<chain>-<hash>.db`), keyed with HKDF(root key, `assert-wallet-db-v1`). It is never stored: the recovery phrase brings it back. The app refuses to open it on a build without SQLCipher.
- **Policies** (`assert.vault`, plain): `protected` as above; `degraded` on Android 7-10 without strong biometrics (the key is device-only and the app's own prompt runs; the create screen and Settings > Privacy say so); `dev-plain` only in dev builds on a device without a screen lock. A weaker vault is upgraded in place (same KEK, stronger alias) when the device can do better.
- **Restore**. Entering words first compares complete public keys locally. An empty phone offers a reversible comparison with the full public key from a trusted old phone, or a separate unverified confirmation. A shortened key is a hint only. A matching working key is retained. The app checks storage readiness before reporting success. A matching lost key can be repaired. Ambiguous records block setup. See the recovery rules below.
- **Upgrades**: a plain `assert.rootKey` from earlier builds is sealed on first unlock. Legacy database export uses a temporary SQLCipher file. The transfer token, table counts, wallet user, settings owner, network and SQLite integrity check must agree. Before removing the source, Assert compares every application table in both directions inside one transaction. This assumes exclusive use of the files by the app. A same-count change or shared legacy file stops migration. Ordinary opens also reject ambiguous settings and unrelated users before changing the schema. An independent encrypted destination blocks export. Keep both copies until the conflict is resolved.
- Plain in the keychain, because the app reads them before unlock: the backup flag and the Testing settings (issuer, certifier, appearance).

### Recovery rules

- **Automatic copies** can save changed complete records to a user-selected private folder when Home opens. Enabling this requires a new native build on iOS. The device retains the folder grant and check dates. The app cannot verify cloud replication.
- **Card status** uses a separate issuer check with the issuer identity pinned. A pause only protects services that consult this issuer. See the [recovery guide](../../docs/recovery-implementation.md) for deployment limits.
- **Test wallet recovery** requires a development build on testnet with `EXPO_PUBLIC_ASSISTED_PILOT=1`. It can reconstruct a test wallet from its pilot card and either helper on an empty phone. This is separate from disposable practice. Keep it disabled for distribution and use only throwaway wallets pending independent review.

- **Settings → Recovery → Move to a new phone** can save an optional encrypted identity file. On a clean phone use **My identity file and 24 words**. The first step checks the words and file before wallet setup. The second requires confirmation before restoring completed ID records and passport certificates. The **Recovery** screen shows phrase status, identity backup freshness, practice contacts and unfinished imports. A reviewed import can add compatible records and repair missing evidence. Incomplete files preserve duplicate-request guards. Service access still needs a separate check. See the [transfer and trial guide](../../docs/recovery-implementation.md).
- **Assisted recovery trial** is available in development or with `EXPO_PUBLIC_RECOVERY_TRIAL=1`. It only handles a disposable test key. Leave the flag unset for distribution. A real wallet still requires its 24 words after phone loss.
- **Check my backup** requires authentication before entry. It leaves the vault, quiz status and DID history alone. Quiz and restore evidence includes the full wallet identity and network. Legacy unbound flags require another quiz before scanning. A match by itself grants nothing. Practice contacts only handle sample data.
- **Exposure and loss**. The app cannot revoke a copied phrase, reset the device passcode, restore a lost wallet without a working copy or its words, or transfer accounts at an issuer. Help is available offline. Keep the existing phone until the new phone and any required accounts have been checked.
- **Safe default**. A different wallet can only be installed in an internal build with `EXPO_PUBLIC_ENABLE_WALLET_REPLACEMENT=1`. Leave this unset for distribution until the physical-device checks and security review are complete. The storage API checks the same flag, the expected active generation, the existing key and the user's device authentication. Never use real wallets for these tests.
- **Interruption**. A device-only SQLite journal in `src/platform/recoveryJournal.ts` holds a random operation ID and phase. When replacing a key, it also records the previous generation ID and network independently of the candidate. SecureStore keeps two device-only copies of the encrypted candidate and previous alias. The journal controls selection. For a first installation it records the purpose and network independently until setup finishes. If both encrypted setup copies disappear after registration, finishing requires that first-install record, a fresh unlock, consistent active generation, marker and registration, verified storage and no prior wallet. A first creation never receives restoration credit. A conflicting identity, generation or network stops recovery. Before commit the app discards only the candidate on restart. After commit it rechecks the candidate through the native keystore, verifies any existing destination database and completes publication and cleanup before normal use. Missing or contradictory records pause the operation. Explicit deletion has a separate durable intent. Local coordination cannot protect against loss of the device or a complete rollback of all stores.
- **Compatibility**. Existing v1 vaults remain readable. New, migrated and restored wallets use a v2 record with its encrypted envelope. Earlier builds reject that format. For a release rollback, keep this reader and the journal recovery path, and disable new switches. Do not downgrade to a v1-only client. A wallet without reliable creation history requires a user decision before creating a digital ID if no local record exists.
- **Data retained**. A different-wallet switch removes the previous device key, photo, face check, the device’s sealed DID copy, practice data and pending payment details. The encrypted certificate database stays on this phone. Deleting the wallet removes the wallet databases for the configured network. Neither operation invalidates other copies of a key.

### Trust and transaction status

The holder relies on the installed app and its updates, OS authentication and device storage. The certifier controls issuance and can sponsor transactions from its own wallet. Recovery gives neither the certifier nor practice contacts the ability to reconstruct the root, spend as the holder or disable other copies. Comparison codes authorize no operation.

Each outstanding sponsorship is tracked separately in sealed storage. Concurrent retries share the same payment attempt and acknowledge only that record. Automatic retries pause after three failed app sessions per payment. Home offers manual retry. A fresh verification waits only for its own remittance. The certifier can return the original payment to the same authenticated holder presenting the same verified document. If an active payment disappears before the wallet acknowledges it, a retry requests the identical payment again and checks its identifier. The app reports successful passport verification separately from pending payment. Older payments get up to 1.5 seconds for background settlement. The foreground wait per storage operation is five seconds and the wait for payment acceptance is 15 seconds. An unresolved queue check pauses verification. Background work keeps its original wallet pinned. A verified holder with pending sponsorship can use an existing ID or review wallet fees when spendable outputs are present. The wallet decides whether funds suffice. A reservation without a signed draft requires operator investigation.

The app saves a unique intent in SQLCipher and sealed device storage before each DID issuance or document request. If the document reference was lost, it searches for the exact request. It releases a matching unsigned action only after the wallet confirms cancellation. A recovered signed document must match the transaction ID, issuance input, amount and document output. When an unfinished sealed record survives without usable wallet history, check the original wallet or contact the issuer. After an interruption it looks up the same operation in the wallet and verifies the returned transaction. Conflicting histories or an unresolved action stop issuance. If both progress copies are absent, one acknowledged transaction pair matching the wallet can restore the ID. Incomplete activity pauses setup. The prior-ID question remains available when no live activity is found. A signed DID transaction remains pending until the wallet reports `unproven` for that specific transaction. A successful submission is still unconfirmed. The app does not independently verify network finality in this flow. For zero-confirmation acceptance, require independent observation of `SEEN_ON_NETWORK` or later and no conflicting transaction. This assumption excludes miner collusion.

### Device-only recovery checks

- **Privacy timeout**. Entry and quiz callbacks expire with the screen. A submitted restore must settle before another entry can begin. A lingering check without a committed decision asks the user to wait.
- **First use**. Creation registers a temporary database and checks device protection again before moving it into place. A failed setup retains the operation. Only an unused first creation with matching evidence and fresh authentication can be discarded after activation. Practice data has no bearing on eligibility.
- **Missing records**. A device-only record ties successful registration to the wallet and network. An intact registration remains authoritative when the primary marker disappears. A conflicting backup stops before file selection. Opening a store checks its core schema, registered owner, foreign keys and individual user references before creating tables. An unowned legacy database with records blocks migration. A missing file blocks normal use. With matching words, a separate decision and authentication, the holder can start with empty records. User history, damaged or conflicting files and stranded sidecars must never be silently replaced. A previously activated vault also requires an existing store if the registration record is missing. A surviving full marker still requires the separate decision. A committed first restore can offer that choice before registration if its independent operation evidence, activated key and remaining owner records agree. Starting empty cannot recover certificates or transaction history.

- **Move to a new phone** asks for a fresh unlock. Each comparison code contains the network, expiry, a random nonce and a digest over these fields and the entire public identity. It expires in two minutes. Anyone who knows the public identity can create a matching code. Compare in person using a trusted old phone. The code grants no authority. The manual path shows the full public key in groups.
- **Words and notes**. Entry, preview, reveal and quiz pages have an extendable two-minute timeout. Submission hides the field immediately. After 15 seconds, Taking too long? offers read-only restart guidance. An expired submission clears the words and keeps new entry blocked while the original restore is still finishing. Checking, prompts and comparison share the deadline from the last edit or explicit extension. A late check cannot reopen the preview. Leaving reveal clears its words. Only quiz questions cross to the check screen and unused questions expire after two minutes. Backgrounding discards phrase state and locks the wallet even between activation and the first Home visit. A fresh device check is required to resume. In-flight work may finish while locked. This limits exposure and does not guarantee erasure from the OS, keyboard or JavaScript heap. Incident notes are anonymous, screen-local self-reports. They send no messages, revoke nothing and disappear when the page closes.
- **Transferred files**. If only databases survive, a backup can identify a matching SQLCipher file. Assert copies it and its WAL into a temporary cache directory for a query-only integrity, network and full owner check. This assumes a quiescent local database. A missing file, legacy database, rollback journal, damaged records or conflicting state blocks this path. A match still requires explicit confirmation and device authentication. Credential validity and service access are separate.
- **Interrupted setup**. Creation and legacy migration use the same staged operation as restore. Only a fresh authenticated read of a consistent pre-journal vault can repair a missing marker. A lost committed native secret can be reprotected with the selected wallet’s matching words and a new device check. Restore tests provider registration on an isolated copy before selection. For a new destination it initializes a temporary database tied to the operation, closes and inspects it, then moves it into place without overwriting existing files. Existing destinations must pass registration in place. The app reads the device key again after registration, which may prompt again. A failed preflight keeps the previous wallet usable. If publication stops before activation, an authenticated user can discard the candidate when the previous wallet still verifies or when the phone is otherwise empty. If a replacement candidate is missing, returning to the previous wallet requires an independent generation record, matching marker and network, fresh unlock and verified storage. Only an unused first creation with matching journal and candidate, explicit authentication and no prior wallet or saved history can be discarded after activation. Its marker and registration must agree with the new key. If the sole wallet file belongs to this setup and has no sidecars, Assert keeps it encrypted as `assert-unused-<chain>-<operation>.db`. Normal discovery ignores that file. Explicit wallet deletion for that network removes it. Cleanup resumes after interruption. A lone unpublished candidate cannot authorize a switch. A matching original legacy key can resume an interrupted migration after a new device check. Migration keeps the original key until storage registration succeeds. Matching words and a new device check can repair a compatible orphaned restore. Once activated, replay verifies the selected key and completes retirement before dropping cleanup metadata. If a deletion intent survives without its journal, normal use stays blocked until the user explicitly reauthorizes deletion.
- **Ownership and cancellation**. The document routes and issuance jobs check backup status. Closing a screen does not cancel work already submitted to a wallet or issuer. Deletion or replacement must wait until wallet jobs settle. New DID and sponsorship records include the network. A DID store also checks the initiating wallet generation. Isolated history prevents new creation. Unbound plaintext remains on the device for investigation.
- **Protection changes**. The app stores a cleanup reference before creating a stronger handle. It verifies the new handle with a fresh check and reopens the envelope before switching. It reads back the new descriptor before retiring the weaker handle. Replay rechecks available protection at the next wallet open.
- **Android**. API 24–29 transient capability failures stop provisioning. Screen-lock-only storage requires an explicit choice. The Expo SecureStore patch checks the result of the Android encrypted write. The app overrides both Android backup-rule resources to exclude SecureStore and assert_keystore. Recheck the packaged manifest, resource IDs and exclusions on upgrades.

See [the device checklist](../../docs/release-0.1-checklist.md) for release gates.
