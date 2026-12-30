import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Assert',
  slug: 'assert-identity',
  scheme: 'assert',
  ios: {
    ...config.ios,
    // A real iPad app: full width, any orientation, Split View and Stage Manager left on (no
    // requireFullScreen). The iPhone stays portrait (app.json `orientation`).
    supportsTablet: true,
    bundleIdentifier: process.env.ASSERT_BUNDLE_ID ?? 'org.bsvassociation.assert.dev',
    infoPlist: {
      // Standard algorithms only (HTTPS, ECDSA, AES-GCM via @bsv/sdk), as in bsv-ticker and bsv-wallet.
      ITSAppUsesNonExemptEncryption: false,
      // LAN http for dev services. Not the certifier: the SDK requires HTTPS on a public hostname for issuance.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
      'UISupportedInterfaceOrientations~ipad': [
        'UIInterfaceOrientationPortrait',
        'UIInterfaceOrientationPortraitUpsideDown',
        'UIInterfaceOrientationLandscapeLeft',
        'UIInterfaceOrientationLandscapeRight',
      ],
    },
  },
  android: {
    ...config.android,
    // 'assert' is a Java keyword, so it can't be a package segment as in the iOS bundle id.
    package: process.env.ASSERT_ANDROID_PACKAGE ?? 'org.bsvassociation.assertid.dev',
    // expo-screen-capture declares these for its screenshot listener, which the app does not use;
    // FLAG_SECURE (preventScreenCaptureAsync) needs neither. Its DETECT_SCREEN_CAPTURE stays: the
    // module registers a capture callback on load (Android 14+) and throws without it. It is a
    // normal permission, granted at install with no prompt.
    blockedPermissions: ['android.permission.READ_EXTERNAL_STORAGE', 'android.permission.READ_MEDIA_IMAGES'],
  },
  plugins: [
    ...(config.plugins ?? []),
    [
      'expo-nfc-passport-reader',
      {
        nfcReaderUsageDescription:
          'Assert reads your passport chip to check it was issued by your country.',
      },
    ],
    ['expo-camera', { cameraPermission: 'Assert uses the camera to read your passport and scan wallet comparison and practice codes.', microphonePermission: false }],
    'expo-secure-store',
    './plugins/withWalletBackupRules',
    // The wallet's storage on the phone (src/storage/sqlite).
    // SQLCipher: the wallet database is encrypted (key derived from the wallet key, src/secrets/dbKey.ts).
    ['expo-sqlite', { useSQLCipher: true }],
    // App-level unlock before the wallet key is used or the phrase shown (NSFaceIDUsageDescription).
    ['expo-local-authentication', { faceIDPermission: 'Assert uses Face ID to unlock your wallet.' }],
    'expo-dev-client',
    // onnxruntime-c from a local pod: the trunk pod's download host is broken (plugins/withOnnxruntimeLocalPod.js).
    './plugins/withOnnxruntimeLocalPod',
    // No app snapshot in Android's recent-apps switcher; screenshots still work outside the phrase and passport screens.
    './plugins/withRecentsPrivacy',
    // Phones stay portrait, tablets rotate (decided on the device's shorter edge at launch).
    './plugins/withTabletOrientation',
  ],
});
