import type { WalletInterface } from '@bsv/sdk';
import type { TableCertificateX } from '@bsv/wallet-toolbox-mobile';
import { PASSPORT_CERT_TYPE, type DidCreationState } from 'identity-core';
import type { Chain } from '../config';
import type { StorageExpoSQLite } from '../storage/sqlite/StorageExpoSQLite';
import { listPassportCertificates } from '../certificate/decrypt';
import { digest, IdentityFileError, readIdentityFile, recordDigest, verifyRecords, type FileSummary, type IdentityRecords, type SavedCertificate } from './identityFile';
import { asCertificate, DID, IMPORT, PROOF, resolveHistory, type HistoryHints } from './identityHistory';

type Rows = { key: string; value: string }[];
export type Review = {
  added: number; kept: number; skipped: number; addsId: boolean; repairs: number; paused: number;
  matchesCurrent: boolean; token: string;
};
function conflict(): never { throw new IdentityFileError('conflict'); }

function requests(rows: Rows, certificates: SavedCertificate[]) {
  const receipts = [];
  const pending = [];
  for (const { key, value } of rows) {
    const { serial, digest, request } = JSON.parse(value);
    if (!request && serial && digest && certificates.some(c => c.serialNumber === serial)) {
      receipts.push({ key, serial, digest });
    } else {
      // Only a duplicate guard travels. The original phone keeps its exact request.
      pending.push(key);
    }
  }
  return { receipts, pending };
}

export async function collectRecords(wallet: WalletInterface, db: StorageExpoSQLite, state: DidCreationState | null, partial = false) {
  const saved = await db.getKeyValue(PROOF);
  const unfinishedDid = partial || !!state && state.stage !== 'done' || !state && !!(await db.getKeyValue(IMPORT))?.startsWith('pending:');
  const history = unfinishedDid ? null : await db.didHistory();
  const proof = history ?? (saved ? JSON.parse(saved) : undefined);
  const certificates: SavedCertificate[] = (await listPassportCertificates(wallet)).map(c => {
    if (!c.keyring) throw new IdentityFileError('invalid');
    const { subject, type, certifier, serialNumber, fields, keyring, revocationOutpoint, signature } = c;
    return { subject, type, certifier, serialNumber, fields, keyring, revocationOutpoint, signature };
  });
  const activity = requests(await db.issuanceReceipts(), certificates);
  const records: IdentityRecords = { certificates, proof, unfinishedDid: unfinishedDid || (!proof && !!activity.pending.length), ...activity };
  const { did, localId } = await verifyRecords(wallet, records);
  if ((!state || state.stage === 'done') && (state?.did !== did?.did || state?.issuanceTxid !== did?.issuanceTxid ||
      state?.documentTxid !== did?.documentTxid)) throw new IdentityFileError('history');
  return { records, localId, did };
}

function checkReceipt(existing: string, serial: string, expected: string) {
  const row = JSON.parse(existing);
  if (row.serial === serial && row.digest === expected && !row.request) return true;
  if (row.serial || row.digest) conflict();
  if (row.request) {
    const fields = row.request.fields;
    if (digest(JSON.stringify(Object.keys(fields).sort().map(k => [k, fields[k]]))) !== expected) conflict();
  } else if (row.pending !== true) conflict();
  return false;
}

// Preview and commit use the same plan. All changes are additive, including
// completion of a request whose encrypted fields match the signed card.
export async function importRecords(wallet: WalletInterface, db: StorageExpoSQLite, network: Chain, raw: string,
  hints: HistoryHints | null, active: () => boolean, mode?: 'preview' | Review,
  onPriorId?: (file: FileSummary) => Promise<void>) {
  const { subject, records, did, summary } = await readIdentityFile(wallet, network, raw);
  const history = await resolveHistory(wallet, db, network, hints ?? {}, { ...records, did });
  const { state, proof, unfinished } = history;
  const preview = mode === 'preview';
  const addsId = !!did && !history.saved && !history.local && !history.imported;
  // A verified ID is evidence even if the holder closes review or a later
  // certificate conflict prevents import. Never install records at this point.
  if (preview && onPriorId && (addsId || (summary.unfinishedDid && !state && !history.marker?.startsWith('pending:')))) {
    if (!active()) throw new IdentityFileError('changed');
    await onPriorId(summary);
  }
  const { review, expected, skippedCards } = await db.transaction(async trx => {
    const users = await db.findUsers({ partial: {}, trx });
    const owner = users[0];
    if (users.length !== 1 || !owner || owner.identityKey !== subject) conflict();
    if (!active()) throw new IdentityFileError('changed');
    if (await db.getKeyValue(DID, trx) !== history.saved || await db.getKeyValue(PROOF, trx) !== history.imported ||
        await db.getKeyValue(IMPORT, trx) !== history.marker) throw new IdentityFileError('review');
    const existing = await db.findCertificates({ partial: { type: PASSPORT_CERT_TYPE }, includeFields: true, trx });
    const rows = new Map((await db.issuanceReceipts(trx)).map(r => [r.key, r.value]));
    const changes = new Map<string, string>();
    const additions: TableCertificateX[] = [];
    const removed = new Map<string, string>();
    const missing: NonNullable<TableCertificateX['fields']> = [];
    let repairs = 0;
    const now = new Date();
    const base = { created_at: now, updated_at: now, userId: owner.userId, certificateId: 0 };
    const union = new Map(existing.filter(c => !c.isDeleted).map(c => [c.serialNumber, asCertificate(c)]));
    for (const c of records.certificates) {
      const matches = existing.filter(row => row.serialNumber === c.serialNumber);
      if (matches.some(row => row.isDeleted) || await db.getKeyValue('assert.removed.v1.' + c.serialNumber, trx)) {
        removed.set(c.serialNumber, digest(c.signature));
        continue;
      }
      if (matches.length > 1) conflict();
      const row = matches[0];
      const fields = Object.entries(c.fields).map(([fieldName, fieldValue]) => ({
        ...base, fieldName, fieldValue, masterKey: c.keyring[fieldName]!,
      }));
      if (!row) {
        additions.push({ ...base, type: c.type, certifier: c.certifier, serialNumber: c.serialNumber, subject,
          verifier: c.certifier, revocationOutpoint: c.revocationOutpoint, signature: c.signature, isDeleted: false, fields });
      } else {
        if (row.userId !== owner.userId || row.subject !== subject || row.certifier !== c.certifier ||
            row.signature !== c.signature || row.revocationOutpoint !== c.revocationOutpoint) conflict();
        const present = row.fields ?? [];
        for (const f of present) {
          if (c.fields[f.fieldName] !== f.fieldValue || c.keyring[f.fieldName] !== f.masterKey) conflict();
        }
        const absent = fields.filter(f => !present.some(p => p.fieldName === f.fieldName));
        if (absent.length) repairs++;
        for (const field of absent) missing.push({ ...field, certificateId: row.certificateId });
      }
      union.set(c.serialNumber, c);
    }
    if (removed.size === records.certificates.length && removed.size && !did && !unfinished && !hints?.intent) {
      throw new IdentityFileError(mode && !preview ? 'review' : 'removed');
    }
    for (const { key, serial, digest } of records.receipts ?? []) {
      const prior = rows.get(key);
      if (removed.has(serial)) {
        // Keep any local request intact. Only the duplicate guard may travel
        // without its card, never a completed receipt for a removed card.
        if (prior === undefined) changes.set(key, JSON.stringify({ pending: true }));
        continue;
      }
      if (prior !== undefined && checkReceipt(prior, serial, digest)) continue;
      changes.set(key, JSON.stringify({ serial, digest }));
    }
    for (const key of records.pending ?? []) {
      if (!rows.has(key)) changes.set(key, JSON.stringify({ pending: true }));
    }
    const certificates = [...union.values()];
    const combined = [...new Map([...rows, ...changes])].map(([key, value]) => ({ key, value }));
    const merged = { certificates, proof, unfinishedDid: unfinished, ...requests(combined, certificates) };
    await verifyRecords(wallet, merged);
    if (state?.stage === 'done') {
      if (!history.saved) changes.set(DID, JSON.stringify({ ...state, network }));
      if (!history.local && !history.imported) changes.set(PROOF, JSON.stringify(proof));
    }
    const marker = proof ? 'did:' + summary.fingerprint + ':' + digest(proof.issuanceTxid + proof.documentTxid)
      : (unfinished ? 'pending:' : 'local:') + summary.fingerprint;
    const expected = recordDigest(merged);
    const changed = changes.size || additions.length || missing.length;
    const skippedCards = [...removed.values()];
    const plan: Review = {
      added: additions.length, addsId, skipped: removed.size, kept: existing.filter(c => !c.isDeleted).length,
      matchesCurrent: !changed && !removed.size && expected === summary.digest,
      repairs: repairs + changes.size, paused: merged.pending.length + Number(unfinished),
      token: digest(JSON.stringify([summary.fingerprint, expected, skippedCards, additions.map(c => c.serialNumber),
        missing.map(f => [f.certificateId, f.fieldName]), [...changes.keys()]])),
    };
    if (preview) return { review: plan, expected, skippedCards };
    if (mode && mode.token !== plan.token) throw new IdentityFileError('review');
    for (const card of additions) await db.insertCertificate(card, trx);
    for (const field of missing) await db.insertCertificateField(field, trx);
    for (const [key, value] of changes) await db.setKeyValue(key, value, trx);
    if (changed || (!history.marker && (unfinished || history.imported)) ||
        (history.marker && history.marker.split(':')[0] !== marker.split(':')[0])) {
      await db.setKeyValue(IMPORT, marker, trx);
    }
    if (!active()) throw new IdentityFileError('changed');
    return { review: plan, expected, skippedCards };
  });
  if (!preview) {
    const stored = await db.getKeyValue(DID);
    const checked = await collectRecords(wallet, db, stored ? JSON.parse(stored) : null);
    if (recordDigest(checked.records) !== expected) conflict();
    if (!active()) throw new IdentityFileError('changed');
    return { summary: { ...summary, review }, did: checked.did, checked: checked.records, skippedCards };
  }
  return { summary: { ...summary, review }, did };
}
