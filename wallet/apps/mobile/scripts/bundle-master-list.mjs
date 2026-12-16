// EAS build hook (package.json "eas-build-post-install"): puts the CSCA master list where
// src/flow/masterList.ts bundles it, assets/master-list/masterList.pem (gitignored). The list
// lives in the private repo bsv-blockchain/identity-master-list (ICAO PKD terms keep it out of
// this one, and EAS file variables are capped at 4 KiB); the hook clones it over SSH with the
// read-only deploy key in the EAS file variable MASTER_LIST_DEPLOY_KEY. Without it the phone
// can't establish any passport's issuer, so preview and production builds fail rather than ship
// without one; development builds go on without it.
//
// The PEM is built from ICAO's signed .ml (verified against the reader's anchor, see the app
// README, Master list). Every block must parse as an X.509 certificate, and nothing else may be
// in the file: a list is public certificates only.
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REQUIRED = new Set(['preview', 'production']);

/** @returns {{ bundled: false } | { bundled: true, certificates: number, countries: string[] }} */
export function bundleMasterList({ value, profile, dest }) {
  if (value === undefined || value.trim() === '') {
    if (REQUIRED.has(profile)) {
      throw new Error(
        `No master list for the ${profile} build: set the EAS environment variable MASTER_LIST_DEPLOY_KEY (see the app README, Master list).`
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

const REPO = 'git@github.com:bsv-blockchain/identity-master-list.git';
// GitHub's published ed25519 host key (api.github.com/meta), so the clone trusts nothing else.
const GITHUB_HOST_KEY = 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl';

/** Clones the list repo with the deploy key at `keyPath`; returns the path of its masterList.pem. */
function cloneMasterList(keyPath) {
  const dir = mkdtempSync(join(tmpdir(), 'master-list-'));
  // ssh refuses a private key others can read.
  const key = join(dir, 'key');
  copyFileSync(keyPath, key);
  chmodSync(key, 0o600);
  const hosts = join(dir, 'known_hosts');
  writeFileSync(hosts, `${GITHUB_HOST_KEY}\n`);
  const slash = (p) => p.replaceAll('\\', '/');
  const ssh = `ssh -i "${slash(key)}" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${slash(hosts)}"`;
  const repo = join(dir, 'repo');
  try {
    execFileSync('git', ['clone', '--quiet', '--depth', '1', REPO, repo], { env: { ...process.env, GIT_SSH_COMMAND: ssh }, stdio: 'inherit' });
  } finally {
    rmSync(key);
  }
  const commit = execFileSync('git', ['-C', repo, 'rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
  console.log(`Master list repo at ${commit}.`);
  return join(repo, 'masterList.pem');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  // Read by name: Expo's lint forbids dynamic process.env access.
  const keyPath = process.env.MASTER_LIST_DEPLOY_KEY;
  const r = bundleMasterList({
    value: keyPath ? cloneMasterList(keyPath) : undefined,
    profile: process.env.EAS_BUILD_PROFILE ?? 'development',
    dest: join(here, '..', 'assets', 'master-list', 'masterList.pem'),
  });
  console.log(
    r.bundled
      ? `Master list bundled: ${r.certificates} CSCA certificates, ${r.countries.length} countries.`
      : 'No master list (development build): the phone will not establish passport issuers.'
  );
}
