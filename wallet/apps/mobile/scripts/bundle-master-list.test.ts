import { X509Certificate } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundleMasterList, writeDeployKey } from './bundle-master-list.mjs';

// Synthetic fixtures (scripts/fixtures/master-list), nobody's passports: test.ml is a CMS
// SignedData with ICAO's master list content type, carrying the synthetic Utopia CSCAs
// (services/certifier/test-passports/csca.pem), signed by a signer under anchor.crt.
// other-anchor.crt has the same name as anchor.crt and a different key. wrong-type.ml is the
// same content and signer with the plain id-data content type.
const FIX = join(__dirname, 'fixtures', 'master-list');
const ML = new Uint8Array(readFileSync(join(FIX, 'test.ml')));
const ANCHOR = readFileSync(join(FIX, 'anchor.crt'), 'utf8');
const OTHER_ANCHOR = readFileSync(join(FIX, 'other-anchor.crt'), 'utf8');
const WRONG_TYPE = new Uint8Array(readFileSync(join(FIX, 'wrong-type.ml')));
const CSCAS = readFileSync(join(__dirname, '../../../services/certifier/test-passports/csca.pem'), 'utf8')
  .match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)!
  .map((b) => new X509Certificate(b).fingerprint256)
  .sort();

function dir() {
  const d = mkdtempSync(join(tmpdir(), 'ml-'));
  return { d, dest: join(d, 'assets', 'master-list', 'masterList.pem') };
}

const blocksOf = (pem: string) => pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];

describe('bundleMasterList (EAS build hook)', () => {
  it("bundles the CSCAs of a list whose ICAO signature verifies against the anchor", async () => {
    const { dest } = dir();
    const r = await bundleMasterList({ ml: ML, anchorPem: ANCHOR, profile: 'preview', dest });
    expect(r).toEqual({ bundled: true, certificates: CSCAS.length, countries: ['UT'] });
    const written = readFileSync(dest, 'utf8');
    // Only re-encoded certificate blocks, nothing else from the input.
    expect(written.replace(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g, '').trim()).toBe('');
    expect(blocksOf(written).map((b) => new X509Certificate(b).fingerprint256).sort()).toEqual(CSCAS);
  });

  it('refuses a list signed under another anchor of the same name, and writes nothing', async () => {
    const { dest } = dir();
    await expect(bundleMasterList({ ml: ML, anchorPem: OTHER_ANCHOR, profile: 'production', dest })).rejects.toThrow(/signature/i);
    expect(existsSync(dest)).toBe(false);
  });

  it('refuses a list altered after signing, and writes nothing', async () => {
    const { dest } = dir();
    const tampered = ML.slice();
    // A byte inside the last CSCA, part of the signed content.
    tampered[1000] ^= 0x01;
    await expect(bundleMasterList({ ml: tampered, anchorPem: ANCHOR, profile: 'production', dest })).rejects.toThrow();
    expect(existsSync(dest)).toBe(false);
  });

  it('refuses signed content that is not a CSCA master list', async () => {
    const { dest } = dir();
    await expect(bundleMasterList({ ml: WRONG_TYPE, anchorPem: ANCHOR, profile: 'production', dest })).rejects.toThrow(/content type/i);
    expect(existsSync(dest)).toBe(false);
  });

  it('fails every build profile but development without a list', async () => {
    for (const profile of ['preview', 'production', 'release']) {
      await expect(bundleMasterList({ ml: undefined, anchorPem: ANCHOR, profile, dest: dir().dest })).rejects.toThrow(/MASTER_LIST_DEPLOY_KEY/);
    }
    const { dest } = dir();
    expect(await bundleMasterList({ ml: undefined, anchorPem: ANCHOR, profile: 'development', dest })).toEqual({ bundled: false });
    expect(existsSync(dest)).toBe(false);
  });
});

describe('writeDeployKey', () => {
  const KEY = '-----BEGIN OPENSSH PRIVATE KEY-----\nc3ludGhldGljIG5vdCBhIHJlYWwga2V5\n-----END OPENSSH PRIVATE KEY-----\n';

  it('takes the key from the file an EAS file variable points to', () => {
    const { d } = dir();
    const src = join(d, 'var');
    writeFileSync(src, KEY);
    const dest = join(d, 'key');
    writeDeployKey(src, dest);
    expect(readFileSync(dest, 'utf8')).toBe(KEY);
  });

  it('takes the key itself when the variable holds it as text', () => {
    const { d } = dir();
    const dest = join(d, 'key');
    writeDeployKey(KEY, dest);
    expect(readFileSync(dest, 'utf8')).toBe(KEY);
  });

  it('never puts the value in an error, which would print it in the build log', () => {
    const { d } = dir();
    const value = 'c3ludGhldGljIG5vdCBhIHJlYWwga2V5';
    expect(() => writeDeployKey(value, join(d, 'key'))).toThrow();
    try {
      writeDeployKey(value, join(d, 'key'));
    } catch (e) {
      expect(String(e)).not.toContain(value);
      expect(JSON.stringify(e)).not.toContain(value);
    }
  });
});
