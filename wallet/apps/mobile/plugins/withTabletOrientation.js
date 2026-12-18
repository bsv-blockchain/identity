// Phones stay portrait; tablets turn. After the BSV Wallet app's plugin of the same name.
//
// app.json's `orientation: 'portrait'` is written into both platforms. iOS lets the iPad out
// through `UISupportedInterfaceOrientations~ipad` (app.config.ts), but on Android it locks every
// tablet to portrait, and Android 16 ignores orientation locks on large screens anyway, so a
// tablet would turn into a layout drawn for a phone. Instead the manifest leaves orientation open
// and MainActivity decides at launch from `smallestScreenWidthDp`, the shorter edge in dp, which
// does not change when the device turns: under 600 is a phone and stays portrait, 600 and over is
// a tablet and turns freely. 600 is also where the layout starts to widen (src/ui/layout.ts).
const { withAndroidManifest, withMainActivity } = require('expo/config-plugins');

const MARK = 'smallestScreenWidthDp';
const IMPORT = 'import android.content.pm.ActivityInfo';
const LINE = `
    // Phones stay portrait; a tablet turns any way (plugins/withTabletOrientation.js).
    requestedOrientation =
      if (resources.configuration.smallestScreenWidthDp < 600) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
      else ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED`;

const unlockManifest = (config) =>
  withAndroidManifest(config, (mod) => {
    const main = mod.modResults.manifest.application?.[0]?.activity?.find((a) => a.$?.['android:name'] === '.MainActivity');
    if (!main) throw new Error('withTabletOrientation: no .MainActivity in the manifest');
    main.$['android:screenOrientation'] = 'unspecified';
    return mod;
  });

const lockPhones = (config) =>
  withMainActivity(config, (mod) => {
    const { contents, language } = mod.modResults;
    if (language !== 'kt') throw new Error(`withTabletOrientation: MainActivity is ${language}, expected kt`);
    if (contents.includes(MARK)) return mod;
    const anchor = 'super.onCreate(null)';
    if (!contents.includes(anchor)) throw new Error('withTabletOrientation: no super.onCreate(null) in MainActivity');
    let next = contents.replace(anchor, anchor + LINE);
    if (!next.includes(IMPORT)) next = next.replace('import android.os.Build', `${IMPORT}\nimport android.os.Build`);
    mod.modResults.contents = next;
    return mod;
  });

module.exports = (config) => lockPhones(unlockManifest(config));
