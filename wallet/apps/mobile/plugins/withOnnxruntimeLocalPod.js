// Builds a local onnxruntime-c pod in vendor/onnxruntime-c (plugins/onnxruntimePod.mjs) and points
// the Podfile at it instead of the trunk pod. Every trunk onnxruntime-c podspec downloads from
// download.onnxruntime.ai, which serves a certificate for *.azureedge.net, so pod install fails
// (microsoft/onnxruntime#34408). Both steps run in iOS prebuild, which comes after the dependencies
// are installed and before pod install. Remove this plugin and onnxruntimePod.mjs once that host
// is fixed.
const path = require('node:path');
const { withDangerousMod, withPodfile } = require('expo/config-plugins');

const POD_LINE = "  pod 'onnxruntime-c', :path => '../vendor/onnxruntime-c'";

/** Adds the local pod at the top of the app target, once. */
function addLocalPod(podfile) {
  if (podfile.includes(POD_LINE)) return podfile;
  const anchor = /^[ \t]*use_expo_modules![ \t]*$/m;
  const match = podfile.match(anchor);
  if (!match) throw new Error('withOnnxruntimeLocalPod: no use_expo_modules! line in the Podfile to add the onnxruntime-c pod after.');
  const end = match.index + match[0].length;
  return `${podfile.slice(0, end)}\n${POD_LINE}${podfile.slice(end)}`;
}

function withOnnxruntimeLocalPod(config) {
  config = withDangerousMod(config, [
    'ios',
    async (c) => {
      const { ORT, ensurePod } = await import('./onnxruntimePod.mjs');
      const result = await ensurePod(path.join(c.modRequest.projectRoot, 'vendor', 'onnxruntime-c'));
      console.log(
        result === 'built'
          ? `onnxruntime-c ${ORT.version} pod built from the verified NuGet package in vendor/onnxruntime-c.`
          : `onnxruntime-c ${ORT.version} pod already in vendor/onnxruntime-c.`,
      );
      return c;
    },
  ]);
  return withPodfile(config, (c) => {
    c.modResults.contents = addLocalPod(c.modResults.contents);
    return c;
  });
}

module.exports = withOnnxruntimeLocalPod;
module.exports.addLocalPod = addLocalPod;
module.exports.POD_LINE = POD_LINE;
