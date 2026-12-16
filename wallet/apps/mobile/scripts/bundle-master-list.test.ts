import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundleMasterList } from './bundle-master-list.mjs';

// Synthetic Utopia CSCAs (services/certifier/test-passports): real X.509, nobody's passports.
const FIXTURE = readFileSync(join(__dirname, '../../../services/certifier/test-passports/csca.pem'), 'utf8');
const COUNT = (FIXTURE.match(/BEGIN CERTIFICATE/g) ?? []).length;

function dir() {
  const d = mkdtempSync(join(tmpdir(), 'ml-'));
  return { d, dest: join(d, 'assets', 'master-list', 'masterList.pem') };
}

describe('bundleMasterList (EAS build hook)', () => {
  it('copies a list given as file contents and reports its size and countries', () => {
    const { dest } = dir();
    const r = bundleMasterList({ value: FIXTURE, profile: 'preview', dest });
    expect(readFileSync(dest, 'utf8')).toBe(FIXTURE);
    expect(r).toEqual({ bundled: true, certificates: COUNT, countries: ['UT'] });
  });

  it('copies a list given as a path (the file in the cloned list repo)', () => {
    const { d, dest } = dir();
    const src = join(d, 'secret.pem');
    writeFileSync(src, FIXTURE);
    expect(bundleMasterList({ value: src, profile: 'production', dest })).toMatchObject({ bundled: true, certificates: COUNT });
    expect(existsSync(dest)).toBe(true);
  });

  it('fails a preview or production build without a list, and skips a development build', () => {
    expect(() => bundleMasterList({ value: undefined, profile: 'production', dest: dir().dest })).toThrow(/MASTER_LIST_DEPLOY_KEY/);
    expect(() => bundleMasterList({ value: '', profile: 'preview', dest: dir().dest })).toThrow(/MASTER_LIST_DEPLOY_KEY/);
    const { dest } = dir();
    expect(bundleMasterList({ value: undefined, profile: 'development', dest })).toEqual({ bundled: false });
    expect(existsSync(dest)).toBe(false);
  });

  it('refuses a list with a block that does not parse, or no certificates, and writes nothing', () => {
    const broken = FIXTURE.replace(/(BEGIN CERTIFICATE-----\r?\n)[A-Za-z0-9]{8}/, '$1!!!!!!!!');
    for (const value of [broken, 'not a pem', '-----BEGIN CERTIFICATE-----\n-----END CERTIFICATE-----\n']) {
      const { dest } = dir();
      expect(() => bundleMasterList({ value, profile: 'production', dest })).toThrow();
      expect(existsSync(dest)).toBe(false);
    }
  });

  it('refuses a PEM that holds no certificate at all', () => {
    const { dest } = dir();
    const value = '-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEAGb9ECWmEzf6FQbrBZ9w7lshQhqowtrbLDFw4rXAxZuE=\n-----END PUBLIC KEY-----\n';
    expect(() => bundleMasterList({ value, profile: 'production', dest })).toThrow(/no certificates/);
    expect(existsSync(dest)).toBe(false);
  });

  it('refuses anything holding a private key', () => {
    const { dest } = dir();
    const value = `${FIXTURE}\n-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----\n`;
    expect(() => bundleMasterList({ value, profile: 'production', dest })).toThrow(/private key/i);
    expect(existsSync(dest)).toBe(false);
  });
});
