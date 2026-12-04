// Default Expo config, plus `.pem` as an asset type so the CSCA master list
// (assets/master-list/masterList.pem, gitignored) can be bundled and handed to
// the passport reader as a file path. See src/flow/masterList.ts.
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('pem');

// NativeWind compiles global.css (Tailwind + the prototype's colour variables).
module.exports = withNativeWind(config, { input: './global.css' });
