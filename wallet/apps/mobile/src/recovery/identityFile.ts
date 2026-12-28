import { Certificate, Hash, MasterCertificate, Random, Utils, type WalletInterface, type WalletCertificate } from '@bsv/sdk';
import { localDid, NO_REVOCATION_OUTPOINT, PASSPORT_CERT_TYPE, recoverCompletedDid, type DidCreationState } from 'identity-core';
import type { Chain } from '../config';

export const MAX_FILE_BYTES = 512 * 1024;
const prefix = 'ASSERT-IDENTITY-1/';
const keys = /^[0-9a-f]{64}$/;
export type Proof = Parameters<typeof recoverCompletedDid>[1];
export type RestoredDid = Extract<DidCreationState, { stage: 'done' }>;
export type SavedCertificate = WalletCertificate & { keyring: Record<string, string> };
type Receipt = { key: string; serial: string; digest: string };
export type IdentityRecords = { proof?: Proof; certificates: SavedCertificate[]; receipts?: Receipt[] };
export type FileSummary = { created: number; count: number; networkId: boolean; localId: boolean };

export class IdentityFileError extends Error {
  constructor(readonly reason: 'invalid' | 'conflict' | 'empty' | 'limit' | 'history' | 'changed') {
    super(reason);
    this.name = 'IdentityFileError';
  }
}

function requireMatch(value: unknown): asserts value {
  if (!value) throw new IdentityFileError('invalid');
}

function encryption(network: Chain, id: string) {
  return { protocolID: [2, 'assert identity file'] as [2, string], keyID: network + ' ' + id, counterparty: 'self' as const };
}

export function parseFile(raw: string) {
  if (raw.length > MAX_FILE_BYTES) throw new IdentityFileError('limit');
  requireMatch(raw.startsWith(prefix));
  const body = raw.slice(prefix.length);
  const id = body.slice(0, 64);
  const payload = body.slice(65);
  requireMatch(keys.test(id) && body[64] === '/' && payload.length >= 64 && payload.length % 4 === 0 &&
    !/[^A-Za-z0-9+/=]/.test(payload));
  const ciphertext = Utils.toArray(payload, 'base64');
  requireMatch(Utils.toBase64(ciphertext) === payload);
  return { id, ciphertext };
}

// The file carries no root or plaintext passport read. Its outer header contains
// only a version and a random derivation ID. The network is bound twice.
export async function makeIdentityFile(wallet: WalletInterface, network: Chain, records: IdentityRecords) {
  const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
  const id = Utils.toHex(Random(32));
  const { certificates, proof, receipts } = records;
  if (!certificates.length && !proof) throw new IdentityFileError('empty');
  const data = JSON.stringify({ version: 1, subject, network, created: Date.now(), certificates, proof, receipts });
  if (data.length > MAX_FILE_BYTES * 0.74) throw new IdentityFileError('limit');
  const { ciphertext } = await wallet.encrypt({ ...encryption(network, id), plaintext: Utils.toArray(data, 'utf8') });
  const raw = prefix + id + '/' + Utils.toBase64(ciphertext);
  const { summary } = await readIdentityFile(wallet, network, raw);
  return { raw, summary };
}

const claims = ['givenNames', 'surname', 'birthDate', 'nationality', 'issuingState', 'documentExpiry',
  'tier', 'chipFreshness', 'paResult', 'holderDid'];

export async function verifyRecords(wallet: WalletInterface, records: IdentityRecords) {
  const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
  const { certificates, proof, receipts } = records;
  requireMatch(Array.isArray(certificates) && certificates.length <= 100);
  if (proof) {
    for (const tx of [proof.first, proof.second]) {
      requireMatch(Array.isArray(tx) && tx.length > 0 && tx.every(b => Number.isInteger(b) && b >= 0 && b <= 255));
    }
  }
  const did = proof ? await recoverCompletedDid(wallet, proof) : undefined;
  const local = await localDid(wallet);
  let localId = false;
  const seen = new Set<string>();
  for (const c of certificates) {
    requireMatch(c.type === PASSPORT_CERT_TYPE && c.subject === subject && /^0[23][a-f0-9]{64}$/.test(c.certifier) &&
      typeof c.signature === 'string' && c.signature.length > 0 && !seen.has(c.serialNumber) &&
      Utils.toArray(c.serialNumber, 'base64').length === 32 && /^[0-9a-f]{64}\.0$/.test(c.revocationOutpoint));
    seen.add(c.serialNumber);
    for (const values of [c.fields, c.keyring]) {
      requireMatch(Object.keys(values).length === claims.length && claims.every(k => typeof values[k] === 'string' && values[k]));
    }
    const signed = new Certificate(c.type, c.serialNumber, subject, c.certifier, c.revocationOutpoint, c.fields, c.signature);
    requireMatch(await signed.verify());
    const fields = await MasterCertificate.decryptFields(wallet, c.keyring, c.fields, c.certifier);
    if (c.certifier === subject) {
      requireMatch(fields.holderDid === local && fields.paResult === 'self-signed' && fields.tier === '0' &&
        c.revocationOutpoint === NO_REVOCATION_OUTPOINT);
      localId = true;
    } else {
      requireMatch(did && fields.holderDid === did.did && fields.tier === '1' &&
        fields.paResult === 'passive-authentication-passed' && c.revocationOutpoint !== NO_REVOCATION_OUTPOINT);
    }
  }
  if (receipts !== undefined) {
    requireMatch(Array.isArray(receipts) && receipts.length <= certificates.length);
    const used = new Set<string>();
    for (const receipt of receipts) {
      const cert = certificates.find(c => c.serialNumber === receipt.serial && c.certifier !== subject);
      requireMatch(cert && /^assert\.issuance\.v1\.[a-f0-9]{64}$/.test(receipt.key) && !used.has(receipt.key));
      used.add(receipt.key);
      const canonical = Object.keys(cert.fields).sort().map(k => [k, cert.fields[k]]);
      requireMatch(receipt.digest === Utils.toHex(Hash.sha256(JSON.stringify(canonical))));
    }
  }
  return { subject, did, localId };
}

export async function readIdentityFile(wallet: WalletInterface, network: Chain, raw: string) {
  try {
    const { id, ciphertext } = parseFile(raw);
    const { plaintext } = await wallet.decrypt({ ...encryption(network, id), ciphertext });
    const data = JSON.parse(Utils.toUTF8(plaintext));
    requireMatch(data.version === 1 && data.network === network && Number.isSafeInteger(data.created) &&
      data.created > 0 && data.created < 8640000000000000 && (data.proof || data.certificates?.length));
    const records: IdentityRecords = { proof: data.proof, certificates: data.certificates, receipts: data.receipts };
    const { subject, did, localId } = await verifyRecords(wallet, records);
    requireMatch(subject === data.subject);
    const summary: FileSummary = { created: data.created, count: records.certificates.length, networkId: !!did, localId };
    return { records, subject, did, summary };
  } catch (e) {
    if (e instanceof IdentityFileError) throw e;
    throw new IdentityFileError('invalid');
  }
}
