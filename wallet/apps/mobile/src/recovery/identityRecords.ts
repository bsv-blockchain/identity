import { Hash, Utils, type WalletInterface } from '@bsv/sdk';
import type { TableCertificateX } from '@bsv/wallet-toolbox-mobile';
import { PASSPORT_CERT_TYPE, type DidCreationState } from 'identity-core';
import type { Chain } from '../config';
import type { StorageExpoSQLite } from '../storage/sqlite/StorageExpoSQLite';
import { listPassportCertificates } from '../certificate/decrypt';
import { IdentityFileError, readIdentityFile, verifyRecords, type IdentityRecords, type SavedCertificate } from './identityFile';

const PROOF = 'assert.identityProof.v1';
const IMPORT = 'assert.identityImport.v1';
const DID = 'assert.did.v1';

export async function collectRecords(wallet: WalletInterface, db: StorageExpoSQLite, state: DidCreationState | null) {
  if (state && state.stage !== 'done') throw new IdentityFileError('history');
  const saved = await db.getKeyValue(PROOF);
  const history = await db.didHistory();
  if (saved && history) throw new IdentityFileError('history');
  const proof = history ?? (saved ? JSON.parse(saved) : undefined);
  const certificates: SavedCertificate[] = (await listPassportCertificates(wallet)).map(c => {
    if (!c.keyring) throw new IdentityFileError('invalid');
    const { subject, type, certifier, serialNumber, fields, keyring, revocationOutpoint, signature } = c;
    return { subject, type, certifier, serialNumber, fields, keyring, revocationOutpoint, signature };
  });
  const receipts = [];
  for (const { key, value } of await db.issuanceReceipts()) {
    const { serial, digest, request } = JSON.parse(value);
    if (request || !serial || !digest) throw new IdentityFileError('history');
    if (certificates.some(c => c.serialNumber === serial)) receipts.push({ key, serial, digest });
  }
  const records: IdentityRecords = { certificates, proof, receipts };
  const { did, localId } = await verifyRecords(wallet, records);
  if ((state?.did !== did?.did) || state?.issuanceTxid !== did?.issuanceTxid || state?.documentTxid !== did?.documentTxid) {
    throw new IdentityFileError('history');
  }
  return { records, localId, did };
}

function conflict(): never { throw new IdentityFileError('conflict'); }

// Restore only to an empty identity store. No overwriting a newer credential,
// importing over a pending request, or bringing back a locally deleted card.
export async function importRecords(wallet: WalletInterface, db: StorageExpoSQLite, network: Chain, raw: string,
  current: DidCreationState | null, active: () => boolean) {
  const { subject, records, did, summary } = await readIdentityFile(wallet, network, raw);
  const fingerprint = (did ? 'did:' : 'local:') + Utils.toHex(Hash.sha256(raw));
  const retry = await db.getKeyValue(IMPORT) === fingerprint;
  if (current && (current.stage !== 'done' || current.did !== did?.did || current.documentTxid !== did.documentTxid ||
      current.issuanceTxid !== did.issuanceTxid)) conflict();
  if (!retry && (await db.hasDidActions() || await db.getKeyValue(PROOF))) conflict();
  await db.transaction(async trx => {
    const users = await db.findUsers({ partial: {}, trx });
    const owner = users[0];
    if (users.length !== 1 || !owner || owner.identityKey !== subject) conflict();
    if (!active()) throw new IdentityFileError('changed');
    const existing = await db.findCertificates({ partial: { type: PASSPORT_CERT_TYPE }, trx });
    const receipt = await db.getKeyValue(IMPORT, trx);
    if (retry && receipt === fingerprint) return;
    if (receipt !== undefined || existing.length || (await db.issuanceReceipts(trx)).length) conflict();
    const local = await db.getKeyValue(DID, trx);
    if (local !== undefined) {
      const row = JSON.parse(local);
      if (!current || row.stage !== 'done' || row.did !== did?.did || row.issuanceTxid !== did?.issuanceTxid ||
          row.documentTxid !== did?.documentTxid || (row.network && row.network !== network)) conflict();
    }
    const now = new Date();
    const base = { created_at: now, updated_at: now, userId: owner.userId, certificateId: 0 };
    for (const c of records.certificates) {
      const entry: TableCertificateX = {
        ...base, type: c.type, certifier: c.certifier, serialNumber: c.serialNumber, subject,
        verifier: c.certifier, revocationOutpoint: c.revocationOutpoint, signature: c.signature, isDeleted: false,
        fields: Object.entries(c.fields).map(([fieldName, fieldValue]) => ({
          ...base, fieldName, fieldValue, masterKey: c.keyring[fieldName]!,
        })),
      };
      await db.insertCertificate(entry, trx);
    }
    if (did) {
      await db.setKeyValue(DID, JSON.stringify({ ...did, network }), trx);
      await db.setKeyValue(PROOF, JSON.stringify(records.proof), trx);
    }
    for (const { key, serial, digest } of records.receipts ?? []) {
      await db.setKeyValue(key, JSON.stringify({ serial, digest }), trx);
    }
    await db.setKeyValue(IMPORT, fingerprint, trx);
    if (!active()) throw new IdentityFileError('changed');
  });
  // Re-read through the same provider the Identity screen uses, including
  // on a retry after the transaction committed but its response was lost.
  const stored = await db.getKeyValue(DID);
  const checked = await collectRecords(wallet, db, stored ? JSON.parse(stored) : null);
  if (records.receipts && !records.receipts.every(receipt => checked.records.receipts?.some(held =>
      held.key === receipt.key && held.digest === receipt.digest && held.serial === receipt.serial))) conflict();
  if (checked.did?.did !== did?.did || checked.did?.documentTxid !== did?.documentTxid ||
      !records.certificates.every(c => checked.records.certificates.some(held =>
        held.serialNumber === c.serialNumber && held.signature === c.signature))) conflict();
  return { summary, did };
}
