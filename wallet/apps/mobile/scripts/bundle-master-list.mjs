// EAS build hook (package.json "eas-build-post-install"): puts the CSCA master list where
// src/flow/masterList.ts bundles it, assets/master-list/masterList.pem (gitignored). The list
// comes from the EAS environment variable MASTER_LIST_PEM, either the PEM itself or, for an EAS
// file variable, the path EAS wrote it to. Without it the phone can't establish any passport's
// issuer, so preview and production builds fail rather than ship without one; development
// builds go on without it.
//
// The PEM is built from ICAO's signed .ml (verified against the reader's anchor, see the app
// README, Master list). Every block must parse as an X.509 certificate, and nothing else may be
// in the file: a list is public certificates only.
import { X509Certificate } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED = new Set(['preview', 'production']);

/** @returns {{ bundled: false } | { bundled: true, certificates: number, countries: string[] }} */
export function bundleMasterList({ value, profile, dest }) {
  if (value === undefined || value.trim() === '') {
    if (REQUIRED.has(profile)) {
      throw new Error(
        `No master list for the ${profile} build: set the EAS environment variable MASTER_LIST_PEM (see the app README, Master list).`
      );
    }
    return { bundled: false };
  }
  const pem = value.includes('-----BEGIN') ? value : readFileSync(value, 'utf8');
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(pem)) throw new Error('The master list holds a private key; refusing it.');
  const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? [];
  if (blocks.length === 0) throw new Error('The master list holds no certificates.');
  const countries = new Set();
  for (const block of blocks) {
    // Throws on a block that isn't a certificate: a malformed extraction must not ship.
    const cert = new X509Certificate(block);
    const c = /(?:^|\n)C=([A-Z]{2})/.exec(cert.subject);
    if (c !== null) countries.add(c[1]);
  }
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, pem);
  return { bundled: true, certificates: blocks.length, countries: [...countries].sort() };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  const r = bundleMasterList({
    // Read by name: Expo's lint forbids dynamic process.env access.
    value: process.env.MASTER_LIST_PEM,
    profile: process.env.EAS_BUILD_PROFILE ?? 'development',
    dest: join(here, '..', 'assets', 'master-list', 'masterList.pem'),
  });
  console.log(
    r.bundled
      ? `Master list bundled: ${r.certificates} CSCA certificates, ${r.countries.length} countries.`
      : 'No master list (development build): the phone will not establish passport issuers.'
  );
}
