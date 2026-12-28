import type { WalletInterface } from '@bsv/sdk';
import type { TableCertificateX } from '@bsv/wallet-toolbox-mobile';
import { PASSPORT_CERT_TYPE, recoverCompletedDid, type DidCreationState } from 'identity-core';
import type { Chain } from '../config';
import type { StorageExpoSQLite } from '../storage/sqlite/StorageExpoSQLite';
import { digest, IdentityFileError, verifyRecords, type Proof, type RestoredDid, type SavedCertificate } from './identityFile';

export const PROOF = 'assert.identityProof.v1';
export const IMPORT = 'assert.identityImport.v1';
export const DID = 'assert.did.v1';

export function unresolved(): never {
  throw Object.assign(new Error('Check existing digital ID records.'), { name: 'DidHistoryPending' });
}

export type HistoryHints = {
  sealed?: string | null;
  allowPartial?: boolean;
  intent?: { did?: string; unfinished: boolean; requests: string[] } | null;
};

export function asCertificate(row: TableCertificateX): SavedCertificate {
  const { type, subject, certifier, serialNumber, revocationOutpoint, signature } = row;
  const fields = Object.fromEntries((row.fields ?? []).map(f => [f.fieldName, f.fieldValue]));
  const keyring = Object.fromEntries((row.fields ?? []).map(f => [f.fieldName, f.masterKey]));
  return { type, subject, certifier, serialNumber, revocationOutpoint, signature, fields, keyring };
}

// A verified incoming file may supply missing evidence during an explicit
// repair. Ordinary reads must never infer a new identity from missing rows.
export async function resolveHistory(wallet: WalletInterface | undefined, db: StorageExpoSQLite, network: Chain,
  hints: HistoryHints = {}, incoming?: { did?: RestoredDid; proof?: Proof; pending?: string[]; expectedDid?: string; unfinishedDid?: boolean }) {
  const saved = await db.getKeyValue(DID);
  const a = saved ? JSON.parse(saved) : null;
  const b = hints.sealed ? JSON.parse(hints.sealed) : null;
  if ((saved !== undefined && !a) || (hints.sealed != null && !b)) unresolved();
  const record = a ?? b;
  const imported = await db.getKeyValue(PROOF);
  const marker = await db.getKeyValue(IMPORT);
  const cards = await db.findCertificates({ partial: { type: PASSPORT_CERT_TYPE }, includeFields: true });
  const networkCards = cards.filter(c => c.subject !== c.certifier);
  const receipts = await db.issuanceReceipts();
  const prior = marker?.startsWith('did:') || marker?.startsWith('pending:') || networkCards.length ||
    receipts.length || hints.intent?.did || hints.intent?.unfinished;
  for (const row of [a, b]) {
    if (row && row.network !== undefined && row.network !== network) unresolved();
  }
  if (a && b && (b.issuanceTxid && b.issuanceTxid !== a.issuanceTxid ||
      b.documentTxid && b.documentTxid !== a.documentTxid || b.did && b.did !== a.did ||
      a.stage === b.stage && b.description && b.description !== a.description)) unresolved();
  if (record && record.stage !== 'done') {
    if (marker?.startsWith('did:') || networkCards.length || receipts.length || hints.intent?.did || imported || incoming?.did || incoming?.expectedDid ||
        !['issuance-pending', 'issuance-signed', 'issuance-sent', 'document-intent', 'document-pending', 'document-signed'].includes(record.stage) ||
        (!saved && (!await db.hasDidActions() || ['issuance-pending', 'document-intent'].includes(record.stage)))) unresolved();
    return { state: record as DidCreationState, saved, imported, marker, unfinished: true };
  }

  const constraints = [hints.intent?.did, marker?.startsWith('pending:') ? marker.split(':')[2] : undefined,
    incoming?.expectedDid].filter(Boolean);
  if (new Set(constraints).size > 1) throw new IdentityFileError('differentId');
  const expectedDid = constraints[0];
  const local = await db.didHistory();
  const proof: Proof | undefined = local ?? (imported ? JSON.parse(imported) : incoming?.proof);
  if (!proof) {
    if (record || imported || networkCards.length || marker?.startsWith('did:')) unresolved();
    const unfinished = !!(prior || incoming?.unfinishedDid || incoming?.pending?.length);
    if (unfinished && !incoming && !hints.allowPartial) unresolved();
    return { state: null, saved, imported, marker, unfinished, expectedDid };
  }
  if (!wallet) unresolved();
  const state = await recoverCompletedDid(wallet, proof).catch(unresolved);
  const expectedPair = marker?.startsWith('did:') && marker.split(':')[2];
  if (expectedPair && expectedPair !== digest(state.issuanceTxid + state.documentTxid)) unresolved();
  function agrees(row: RestoredDid) {
    return row.did === state.did && row.issuanceTxid === state.issuanceTxid && row.documentTxid === state.documentTxid;
  }
  if (local && imported && !agrees(await recoverCompletedDid(wallet, JSON.parse(imported)).catch(unresolved))) unresolved();
  if ((a && !agrees(a)) || (b?.stage === 'done' && !agrees(b))) unresolved();
  if ((expectedDid && expectedDid !== digest(state.did)) || (incoming?.did && !agrees(incoming.did))) {
    throw new IdentityFileError('differentId');
  }
  // For repairs, the full proposed union is checked before any writes.
  if (!incoming && !hints.allowPartial && hints.intent?.requests.length) {
    const present = new Set(receipts.map(r => digest(r.key)));
    if (hints.intent.requests.some(key => !present.has(key))) unresolved();
  }
  if (!incoming && networkCards.length) {
    const certificates = networkCards.filter(c => !c.isDeleted).map(asCertificate);
    await verifyRecords(wallet, { certificates, proof }).catch(unresolved);
  }
  return { state, proof, local, saved, imported, marker, unfinished: false };
}
