import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORT, buildPod, checkPackage, downloadPackage, ensurePod, podspec } from './onnxruntimePod.mjs';

const FAKE = readFileSync(new URL('./fixtures/fake-onnxruntime.nupkg', import.meta.url));
const dirs: string[] = [];
function tempDest(): string {
  const d = mkdtempSync(join(tmpdir(), 'ort-test-'));
  dirs.push(d);
  return join(d, 'onnxruntime-c');
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('onnxruntime-c local pod', () => {
  it('refuses a package of the wrong size', () => {
    expect(() => checkPackage(Buffer.from('not a nupkg'))).toThrow(/bytes/);
  });

  it('refuses a package of the right size with the wrong contents', () => {
    expect(() => checkPackage(Buffer.alloc(ORT.bytes))).toThrow(/sha512/);
  });

  it('is the onnxruntime-c version the patched onnxruntime-react-native podspec requires', () => {
    const require = createRequire(import.meta.url);
    const dir = dirname(require.resolve('onnxruntime-react-native/package.json'));
    const spec = readFileSync(join(dir, 'onnxruntime-react-native.podspec'), 'utf8');
    expect(spec).toContain(`spec.dependency "onnxruntime-c", "${ORT.version}"`);
    expect(ORT.url).toContain(`/${ORT.version}/`);
    expect(JSON.parse(podspec()).version).toBe(ORT.version);
  });

  it('writes the trunk podspec without the broken download source', () => {
    const spec = JSON.parse(podspec());
    expect(spec.name).toBe('onnxruntime-c');
    expect(spec.vendored_frameworks).toBe('onnxruntime.xcframework');
    expect(spec.static_framework).toBe(true);
    expect(spec.source_files).toBe('Headers/*.h');
    expect(JSON.stringify(spec)).not.toContain('download.onnxruntime.ai');
  });

  it('unpacks the package into a pod: xcframework, device headers, LICENSE and podspec', () => {
    const dest = tempDest();
    buildPod(FAKE, dest);
    expect(existsSync(join(dest, 'onnxruntime.xcframework/ios-arm64/onnxruntime.framework/onnxruntime'))).toBe(true);
    expect(existsSync(join(dest, 'Headers/onnxruntime_c_api.h'))).toBe(true);
    expect(existsSync(join(dest, 'Headers/onnxruntime_cxx_api.h'))).toBe(true);
    expect(readFileSync(join(dest, 'LICENSE'), 'utf8')).toBe('MIT (fake)\n');
    expect(JSON.parse(readFileSync(join(dest, 'onnxruntime-c.podspec.json'), 'utf8')).version).toBe(ORT.version);
    expect(existsSync(join(dest, 'lib'))).toBe(false);
  });

  it('does not download again when the pod for this version is already built', async () => {
    const dest = tempDest();
    const download = vi.fn(async () => FAKE);
    expect(await ensurePod(dest, download)).toBe('built');
    expect(await ensurePod(dest, download)).toBe('present');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('rebuilds a pod left from another version', async () => {
    const dest = tempDest();
    await ensurePod(dest, async () => FAKE);
    const old = readFileSync(join(dest, 'onnxruntime-c.podspec.json'), 'utf8').replace(ORT.version, '0.0.1');
    const { writeFileSync } = await import('node:fs');
    writeFileSync(join(dest, 'onnxruntime-c.podspec.json'), old);
    const download = vi.fn(async () => FAKE);
    expect(await ensurePod(dest, download)).toBe('built');
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('tries the download twice, then refuses a package that does not check out', async () => {
    const fetchFn = vi
      .fn()
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(new Response('truncated'));
    await expect(downloadPackage(fetchFn)).rejects.toThrow(/bytes/);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(fetchFn).toHaveBeenCalledWith(ORT.url);
  });
});
