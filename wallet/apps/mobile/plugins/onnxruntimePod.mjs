// Builds the local onnxruntime-c pod in vendor/onnxruntime-c during iOS prebuild
// (plugins/withOnnxruntimeLocalPod.js), which runs after the dependencies are installed and before
// pod install, on EAS and in local builds alike.
//
// Why: every trunk onnxruntime-c podspec downloads from download.onnxruntime.ai, which serves a
// certificate for *.azureedge.net, so pod install fails (microsoft/onnxruntime#34408). The same
// version's iOS xcframework is in Microsoft's Microsoft.ML.OnnxRuntime NuGet package. It is a
// separate build from the pod archive, with the same version and headers. The package is checked
// against the size and SHA-512 nuget.org publishes before anything is unpacked. Remove this and
// the plugin once that host is fixed.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Must equal the onnxruntime-c version in patches/onnxruntime-react-native@1.24.3.patch.
export const ORT = {
  version: '1.24.3',
  url: 'https://api.nuget.org/v3-flatcontainer/microsoft.ml.onnxruntime/1.24.3/microsoft.ml.onnxruntime.1.24.3.nupkg',
  bytes: 125_168_387,
  sha512: 'brjMic9KUW3XnGlHlDfc2M6RMqUI3Ykzp6pugj+LeidN08GyWPqXUGgSyRk4UdJ6tEMy9+i0AlHqVwNNkdCynA==',
};

/** Throws unless `bytes` is exactly the published package. */
export function checkPackage(bytes) {
  if (bytes.length !== ORT.bytes) throw new Error(`onnxruntime NuGet package is ${bytes.length} bytes, expected ${ORT.bytes}`);
  const hash = createHash('sha512').update(bytes).digest('base64');
  if (hash !== ORT.sha512) throw new Error(`onnxruntime NuGet package sha512 ${hash} does not match ${ORT.sha512}`);
}

/** The trunk onnxruntime-c podspec for ORT.version, without its download source (a path pod has none). */
export function podspec() {
  return `${JSON.stringify(
    {
      name: 'onnxruntime-c',
      version: ORT.version,
      authors: { 'ONNX Runtime': 'onnxruntime@microsoft.com' },
      license: { type: 'MIT', file: 'LICENSE' },
      homepage: 'https://github.com/microsoft/onnxruntime',
      source: { git: 'https://github.com/microsoft/onnxruntime.git', tag: `v${ORT.version}` },
      summary: 'ONNX Runtime C/C++ Pod',
      platforms: { ios: '15.1', osx: '14.0' },
      vendored_frameworks: 'onnxruntime.xcframework',
      static_framework: true,
      weak_frameworks: ['CoreML'],
      source_files: 'Headers/*.h',
      preserve_paths: ['LICENSE'],
      description: 'A pod for the ONNX Runtime C/C++ library.',
      libraries: 'c++',
      pod_target_xcconfig: { OTHER_CPLUSPLUSFLAGS: '-fvisibility=hidden -fvisibility-inlines-hidden' },
    },
    null,
    2,
  )}\n`;
}

function unzip(archive, entries, dest) {
  execFileSync('unzip', ['-q', '-o', archive, ...entries, '-d', dest], { stdio: 'inherit' });
}

/** Unpacks the checked package into `dest` as a pod: the xcframework, its headers and LICENSE. */
export function buildPod(nupkg, dest) {
  const work = mkdtempSync(join(tmpdir(), 'ort-pod-'));
  try {
    const pkg = join(work, 'ort.nupkg');
    writeFileSync(pkg, nupkg);
    unzip(pkg, ['runtimes/ios/native/onnxruntime.xcframework.zip', 'LICENSE'], work);
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(join(dest, 'Headers'), { recursive: true });
    unzip(join(work, 'runtimes/ios/native/onnxruntime.xcframework.zip'), [], dest);
    const headers = join(dest, 'onnxruntime.xcframework/ios-arm64/onnxruntime.framework/Headers');
    for (const h of readdirSync(headers).filter((f) => f.endsWith('.h'))) copyFileSync(join(headers, h), join(dest, 'Headers', h));
    copyFileSync(join(work, 'LICENSE'), join(dest, 'LICENSE'));
    writeFileSync(join(dest, 'onnxruntime-c.podspec.json'), podspec());
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Fetches the package and checks it, trying once more if either fails. */
export async function downloadPackage(fetchFn = fetch) {
  let last;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetchFn(ORT.url);
      if (!res.ok) throw new Error(`onnxruntime NuGet package download failed: ${res.status}`);
      const bytes = Buffer.from(await res.arrayBuffer());
      checkPackage(bytes);
      return bytes;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

/** Builds the pod in `dest` unless the pod for ORT.version is already there. */
export async function ensurePod(dest, download = downloadPackage) {
  const spec = join(dest, 'onnxruntime-c.podspec.json');
  // The podspec is written last, so its presence means a complete pod.
  if (existsSync(spec) && JSON.parse(readFileSync(spec, 'utf8')).version === ORT.version) return 'present';
  buildPod(await download(), dest);
  return 'built';
}
