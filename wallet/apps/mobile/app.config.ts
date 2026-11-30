import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Assert',
  slug: 'assert',
  scheme: 'assert',
  ios: {
    ...config.ios,
    supportsTablet: false,
    bundleIdentifier: process.env.ASSERT_BUNDLE_ID ?? 'org.bsvassociation.assert.dev',
    infoPlist: {
      // Dev builds reach the certifier over plain http on the LAN.
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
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
    ['expo-camera', { cameraPermission: 'Assert scans your passport photo page to read the document.', microphonePermission: false }],
    'expo-secure-store',
    'expo-local-authentication',
    'expo-dev-client',
  ],
});
