// Android 13+: no screenshot of the app in the recent-apps switcher, for every screen.
//
// The recents thumbnail is taken before the app can draw a cover over it, so on Android only the
// system can keep a passport or a certificate out of it. setRecentsScreenshotEnabled(false) does
// that for the whole app and, unlike FLAG_SECURE, still lets people take screenshots (to share a
// problem, for instance). The phrase and passport screens keep FLAG_SECURE as well
// (src/components/PrivacyCover.tsx), which also blocks screenshots there.
const { withMainActivity } = require('expo/config-plugins');

const MARKER = 'setRecentsScreenshotEnabled(false)';

module.exports = function withRecentsPrivacy(config) {
  return withMainActivity(config, (c) => {
    if (c.modResults.language !== 'kt') throw new Error('withRecentsPrivacy: MainActivity is not Kotlin');
    let src = c.modResults.contents;
    if (!src.includes(MARKER)) {
      const anchor = /super\.onCreate\([^)]*\)\n/;
      if (!anchor.test(src)) throw new Error('withRecentsPrivacy: super.onCreate not found in MainActivity');
      src = src.replace(
        anchor,
        (m) => `${m}    // Recents privacy (plugins/withRecentsPrivacy.js).\n    if (Build.VERSION.SDK_INT >= 33) ${MARKER}\n`,
      );
      if (!src.includes('import android.os.Build\n')) src = src.replace(/^package .*\n/m, (m) => `${m}\nimport android.os.Build\n`);
    }
    c.modResults.contents = src;
    return c;
  });
};
