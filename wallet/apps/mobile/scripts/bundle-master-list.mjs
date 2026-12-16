// EAS build hook (package.json "eas-build-post-install"): puts the CSCA master list where
// src/flow/masterList.ts bundles it, assets/master-list/masterList.pem (gitignored).
//
// The list is ICAO's signed master list (.ml) from the private repo
// bsv-blockchain/identity-master-list (ICAO PKD terms keep it out of this one, and EAS file
// variables are capped at 4 KiB), at the commit pinned below. The hook clones it over SSH with
// the read-only deploy key in the EAS variable MASTER_LIST_DEPLOY_KEY, verifies ICAO's signature
// against the reader's compiled-in anchor (the UN CSCA), and bundles only the certificates from
// the verified content. Trust rests on ICAO's signature, not on who can push to that repo; the
// phone gets a PEM, so the list keeps working after ICAO's list signer certificate expires.
//
// Without a list the phone can't establish any passport's issuer, so every build but a
// development build fails rather than ship without one.
import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as asn1js from 'asn1js';
import * as pkijs from 'pkijs';

/** id-icao-cscaMasterList, the eContentType of ICAO's signed master list (ICAO Doc 9303-12). */
const CSCA_MASTER_LIST = '2.23.136.1.1.2';
const MAX_NODES = 1_000_000;

const derOf = (pem) => {
  const m = /-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/.exec(pem);
  if (m === null) throw new Error('The anchor is not a PEM certificate.');
  return Buffer.from(m[1].replace(/\s+/g, ''), 'base64');
};
const view = (bytes) => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);

/**
 * Verifies a signed master list against `anchorPem` and returns the CSCA certificates its
 * signed content carries, re-encoded as PEM. Throws unless every signer's signature verifies
 * and chains to the anchor, and the content is a CSCA master list.
 */
async function verifiedCertificates(ml, anchorPem) {
  // The real list (600+ certificates) runs past asn1js's default cap of 10,000 nodes.
  const asn = asn1js.fromBER(view(ml), { maxNodes: MAX_NODES });
  if (asn.offset === -1) throw new Error('The master list is not DER.');
  const info = new pkijs.ContentInfo({ schema: asn.result });
  if (info.contentType !== pkijs.ContentInfo.SIGNED_DATA) throw new Error('The master list is not CMS SignedData.');
  const signed = new pkijs.SignedData({ schema: info.content });
  if (signed.encapContentInfo.eContentType !== CSCA_MASTER_LIST) {
    throw new Error(`The master list's content type is ${signed.encapContentInfo.eContentType}, not a CSCA master list.`);
  }
  if (signed.signerInfos.length === 0) throw new Error('The master list has no signers.');
  const anchor = pkijs.Certificate.fromBER(derOf(anchorPem));
  for (let signer = 0; signer < signed.signerInfos.length; signer++) {
    let ok = false;
    try {
      ok = await signed.verify({ signer, trustedCerts: [anchor], checkChain: true, checkDate: new Date() });
    } catch (e) {
      throw new Error(`The master list's ICAO signature does not verify: ${e?.message ?? e}`);
    }
    if (!ok) throw new Error("The master list's ICAO signature does not verify.");
  }
  const content = asn1js.fromBER(signed.encapContentInfo.eContent.getValue(), { maxNodes: MAX_NODES });
  // CscaMasterList ::= SEQUENCE { version INTEGER, certList SET OF Certificate }
  const certList = content.offset === -1 ? undefined : content.result.valueBlock.value?.[1];
  if (!(certList instanceof asn1js.Set)) throw new Error('The signed content is not a CSCA master list.');
  return certList.valueBlock.value.map((c) => new X509Certificate(Buffer.from(c.toBER())).toString());
}

/** @returns {Promise<{ bundled: false } | { bundled: true, certificates: number, countries: string[] }>} */
export async function bundleMasterList({ ml, anchorPem, profile, dest }) {
  if (ml === undefined) {
    if (profile !== 'development') {
      throw new Error(
        `No master list for the ${profile} build: set the EAS environment variable MASTER_LIST_DEPLOY_KEY (see the app README, Master list).`
      );
    }
    return { bundled: false };
  }
  const blocks = await verifiedCertificates(ml, anchorPem);
  if (blocks.length === 0) throw new Error('The master list holds no certificates.');
  const countries = new Set();
  for (const block of blocks) {
    const c = /(?:^|\n)C=([A-Z]{2})/.exec(new X509Certificate(block).subject);
    if (c !== null) countries.add(c[1]);
  }
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, blocks.join(''));
  return { bundled: true, certificates: blocks.length, countries: [...countries].sort() };
}

/**
 * Writes the deploy key to `dest`, readable by its owner only (ssh refuses it otherwise).
 * `value` is the path EAS wrote a file variable to, or the key itself for a plain variable.
 * Errors never carry `value`: the build log is not a place for a key.
 */
export function writeDeployKey(value, dest) {
  if (value.includes('-----BEGIN')) {
    writeFileSync(dest, value.endsWith('\n') ? value : `${value}\n`);
  } else {
    try {
      copyFileSync(value, dest);
    } catch {
      throw new Error('MASTER_LIST_DEPLOY_KEY is neither a private key nor the path of a file holding one.');
    }
  }
  chmodSync(dest, 0o600);
}

const REPO = 'git@github.com:bsv-blockchain/identity-master-list.git';
// The list commit this app ships. Moving to a newer list is a reviewed change here.
const LIST_COMMIT = '593845772ba457ce6228cc74a9988ba333ba23da';
// GitHub's published ed25519 host key (api.github.com/meta), so the clone trusts nothing else.
const GITHUB_HOST_KEY = 'github.com ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOMqqnkVzrm0SdG6UOoqKLsabgH5C9okWi0dh2l9GKJl';

/** Clones the list repo at LIST_COMMIT with the deploy key; returns the bytes of its one .ml. */
function cloneMasterList(keyValue) {
  const dir = mkdtempSync(join(tmpdir(), 'master-list-'));
  const key = join(dir, 'key');
  const hosts = join(dir, 'known_hosts');
  writeFileSync(hosts, `${GITHUB_HOST_KEY}\n`);
  const slash = (p) => p.replaceAll('\\', '/');
  const ssh = `ssh -i "${slash(key)}" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="${slash(hosts)}"`;
  const repo = join(dir, 'repo');
  try {
    writeDeployKey(keyValue, key);
    execFileSync('git', ['clone', '--quiet', REPO, repo], { env: { ...process.env, GIT_SSH_COMMAND: ssh }, stdio: 'inherit' });
  } finally {
    rmSync(key, { force: true });
  }
  execFileSync('git', ['-C', repo, 'checkout', '--quiet', LIST_COMMIT], { stdio: 'inherit' });
  const lists = readdirSync(repo).filter((f) => f.endsWith('.ml'));
  if (lists.length !== 1) throw new Error(`The list repo at ${LIST_COMMIT} holds ${lists.length} .ml files, expected one.`);
  console.log(`Master list ${lists[0]} from the list repo at ${LIST_COMMIT.slice(0, 7)}.`);
  return new Uint8Array(readFileSync(join(repo, lists[0])));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url));
  // The anchor the reader itself verifies signed lists against.
  const reader = dirname(createRequire(import.meta.url).resolve('expo-nfc-passport-reader/package.json'));
  // Read by name: Expo's lint forbids dynamic process.env access.
  const keyValue = process.env.MASTER_LIST_DEPLOY_KEY;
  const r = await bundleMasterList({
    ml: keyValue ? cloneMasterList(keyValue) : undefined,
    anchorPem: readFileSync(join(reader, 'ios', 'assets', 'icaoMasterListAnchor.pem'), 'utf8'),
    profile: process.env.EAS_BUILD_PROFILE ?? 'development',
    dest: join(here, '..', 'assets', 'master-list', 'masterList.pem'),
  });
  console.log(
    r.bundled
      ? `Master list verified against ICAO's anchor and bundled: ${r.certificates} CSCA certificates, ${r.countries.length} countries.`
      : 'No master list (development build): the phone will not establish passport issuers.'
  );
}
