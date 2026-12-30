import { MasterCertificate, verifyNonce, type WalletInterface } from '@bsv/sdk';
import type { TableCertificateX } from '@bsv/wallet-toolbox-mobile';
import { claimsEqual, PASSPORT_CERT_TYPE, type PassportClaims, type DidCreationState } from 'identity-core';
import type { Chain } from '../config';
import type { StorageExpoSQLite } from '../storage/sqlite/StorageExpoSQLite';
import { listPassportCertificates } from '../certificate/decrypt';
import { digest, IdentityFileError, readIdentityFile, recordDigest, verifyRecords, type FileSummary, type IdentityRecords, type SavedCertificate } from './identityFile';
import { asCertificate, DID, IMPORT, PROOF, resolveHistory, type HistoryHints } from './identityHistory';

type Rows = { key: string; value: string }[];
export type Review = {
  added: number; kept: number; skipped: number; addsId: boolean; repairs: number; paused: number;
  unfinishedDid: boolean; matchesCurrent: boolean; token: string; reconciled: number; removals: number;
  additions: { serial: string; issuer?: string }[];
  heldRemovals: { serial: string; issuer?: string }[];
};
function conflict(): never { throw new IdentityFileError('conflict'); }

const REMOVALS = 'assert.removalHistory.v1';
type Tx = Parameters<StorageExpoSQLite['getKeyValue']>[1];

async function removalHistory(db: StorageExpoSQLite, trx?: Tx) {
  const local = (await db.removedCertificates(trx)).map(digest);
  const saved = await db.getKeyValue(REMOVALS, trx);
  const imported = saved === undefined ? [] : JSON.parse(saved);
  if (!Array.isArray(imported)) conflict();
  return new Set<string>([...local, ...imported]);
}

function requests(rows: Rows, certificates: SavedCertificate[], exclusions: Set<string>) {
  const receipts = [];
  const retired = [];
  const pending = [];
  for (const { key, value } of rows) {
    const { serial, digest: fields, request, retired: removal } = JSON.parse(value);
    if (!request && serial && fields && certificates.some(c => c.serialNumber === serial)) {
      receipts.push({ key, serial, digest: fields });
    } else if (!request && typeof serial === 'string' && typeof fields === 'string' &&
        /^[a-f0-9]{64}$/.test(fields) && exclusions.has(digest(serial))) {
      retired.push({ key, removal: digest(serial) });
    } else if (!request && !serial && !fields && removal && exclusions.has(removal)) {
      retired.push({ key, removal });
    } else {
      // Only a duplicate guard travels. The original phone keeps its exact request.
      pending.push(key);
    }
  }
  return { receipts, pending, retired };
}

export async function collectRecords(wallet: WalletInterface, db: StorageExpoSQLite, state: DidCreationState | null, partial = false) {
  const saved = await db.getKeyValue(PROOF);
  const marker = await db.getKeyValue(IMPORT);
  const unfinishedDid = partial || !!state && state.stage !== 'done' || !state && !!marker?.startsWith('pending:');
  const history = unfinishedDid ? null : await db.didHistory();
  const proof = history ?? (saved ? JSON.parse(saved) : undefined);
  const certificates: SavedCertificate[] = (await listPassportCertificates(wallet)).map(c => {
    if (!c.keyring) throw new IdentityFileError('invalid');
    const { subject, type, certifier, serialNumber, fields, keyring, revocationOutpoint, signature } = c;
    return { subject, type, certifier, serialNumber, fields, keyring, revocationOutpoint, signature };
  });
  const exclusions = await removalHistory(db);
  const activity = requests(await db.issuanceReceipts(), certificates, exclusions);
  const records: IdentityRecords = {
    certificates, proof, removed: [...exclusions],
    expectedDid: unfinishedDid && marker?.startsWith('pending:') ? marker.split(':')[2] : undefined,
    unfinishedDid: unfinishedDid || (!proof && !!activity.pending.length), ...activity,
  };
  const { did, localId } = await verifyRecords(wallet, records);
  if ((!state || state.stage === 'done') && (state?.did !== did?.did || state?.issuanceTxid !== did?.issuanceTxid ||
      state?.documentTxid !== did?.documentTxid)) throw new IdentityFileError('history');
  return { records, localId, did };
}

function fieldsDigest(fields: Record<string, string>) {
  return digest(JSON.stringify(Object.keys(fields).sort().map(k => [k, fields[k]])));
}

// Two phones encrypt the same document independently. A new envelope can
// disagree with the original signed result even for an identical request.
// Never replace a completed receipt or a request for different claims.
async function checkReceipt(wallet: WalletInterface, existing: string, cert: SavedCertificate, expected: string) {
  const row = JSON.parse(existing);
  if (row.serial === cert.serialNumber && row.digest === expected && !row.request) return 'held';
  if (row.serial || row.digest) conflict();
  if (!row.request) return row.pending === true ? 'complete' : conflict();
  const { fields, masterKeyring, clientNonce, type } = row.request;
  if (type !== PASSPORT_CERT_TYPE || !fields || !masterKeyring || !clientNonce) conflict();
  if (fieldsDigest(fields) === expected) return 'complete';
  // readIdentityFile already verified the issuer signature, subject, DID
  // and receipt digest. Verify the local request with that same issuer.
  try {
    if (!await verifyNonce(clientNonce, wallet, cert.certifier)) conflict();
    const requested = await MasterCertificate.decryptFields(wallet, masterKeyring, fields, cert.certifier);
    const signed = await MasterCertificate.decryptFields(wallet, cert.keyring, cert.fields, cert.certifier);
    if (!claimsEqual(requested as PassportClaims, signed as PassportClaims)) conflict();
  } catch { conflict(); }
  return 'reconcile';
}

// Preview and commit use the same plan. Binding the prior request to the
// plan prevents resolving a different retry after the holder confirms.
export async function importRecords(wallet: WalletInterface, db: StorageExpoSQLite, network: Chain, raw: string,
  hints: HistoryHints | null, active: () => boolean, mode?: 'preview' | 'rehearse' | Review,
  rememberHistory?: (file: FileSummary) => Promise<void>) {
  const { subject, records, did, summary } = await readIdentityFile(wallet, network, raw);
  const history = await resolveHistory(wallet, db, network, hints ?? {}, { ...records, did });
  const { state, proof, unfinished, expectedDid } = history;
  const preview = mode === 'preview' || mode === 'rehearse';
  const addsId = !!did && !history.saved && !history.local && !history.imported;
  // A verified ID is evidence even if the holder closes review or a later
  // certificate conflict prevents import. Never install records at this point.
  if (mode === 'preview' && rememberHistory && (addsId || (summary.unfinishedDid && !state &&
      (summary.expectedDid || !history.marker?.startsWith('pending:'))))) {
    if (!active()) throw new IdentityFileError('changed');
    await rememberHistory(summary);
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
    const reconciliations = new Map<string, string>();
    const exclusions = await removalHistory(db, trx);
    const before = exclusions.size;
    // A selected setup file is evidence even if it is now offline. Never
    // apply a remote removal to an installed card. Review those separately.
    const incoming = new Set([...(hints?.intent?.removalHashes ?? []), ...(records.removed ?? [])]);
    const heldRemovals: Review['heldRemovals'] = [];
    for (const card of existing) {
      if (card.isDeleted) continue;
      const hash = digest(card.serialNumber);
      if (exclusions.has(hash)) conflict();
      if (incoming.delete(hash)) {
        heldRemovals.push({ serial: card.serialNumber, issuer: card.certifier === subject ? undefined : card.certifier });
      }
    }
    for (const hash of incoming) exclusions.add(hash);
    const removals = exclusions.size - before;
    const additions: TableCertificateX[] = [];
    const removed = new Map<string, string>();
    const missing: NonNullable<TableCertificateX['fields']> = [];
    let repairs = 0;
    const now = new Date();
    const base = { created_at: now, updated_at: now, userId: owner.userId, certificateId: 0 };
    const union = new Map(existing.filter(c => !c.isDeleted).map(c => [c.serialNumber, asCertificate(c)]));
    for (const c of records.certificates) {
      const matches = existing.filter(row => row.serialNumber === c.serialNumber);
      if (matches.some(row => row.isDeleted) || exclusions.has(digest(c.serialNumber))) {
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
    if (removed.size === records.certificates.length && removed.size && !did && !unfinished && !removals && !hints?.intent) {
      throw new IdentityFileError(mode && !preview ? 'review' : 'removed');
    }
    // Authenticated inspection remembers only opaque per-request guards.
    // The local provider returns pending for a guard with no request row.
    const guards = new Set(hints?.intent?.requestKeys ?? []);
    if (mode === 'preview' && rememberHistory) {
      for (const key of summary.requestKeys ?? []) guards.add(key);
    }
    for (const key of guards) {
      if (rows.has(key)) continue;
      rows.set(key, JSON.stringify({ pending: true }));
      if (mode !== 'rehearse') await db.setKeyValue('guard.' + key, '1', trx);
    }
    // A verified, previously issued card may be intentionally absent. Keep
    // just the link between its request guard and the exclusion. Never drop
    // a local retry envelope or change an existing completed receipt.
    function recordRemoval(key: string, removal: string, receiptDigest?: string) {
      const prior = rows.get(key);
      const row = prior && JSON.parse(prior);
      if (row?.request) return;
      if (row?.serial || row?.retired) {
        if ((row.retired ?? digest(row.serial)) !== removal ||
            (row.serial && receiptDigest && row.digest !== receiptDigest)) conflict();
        return;
      }
      if (prior !== undefined && row?.pending !== true) conflict();
      if (exclusions.has(removal)) changes.set(key, JSON.stringify({ retired: removal }));
      else if (!prior) changes.set(key, JSON.stringify({ pending: true }));
    }
    for (const { key, serial, digest: receiptDigest } of records.receipts ?? []) {
      const prior = rows.get(key);
      if (removed.has(serial)) {
        recordRemoval(key, digest(serial), receiptDigest);
        continue;
      }
      if (prior !== undefined) {
        const card = union.get(serial);
        if (!card) conflict();
        const result = await checkReceipt(wallet, prior, card, receiptDigest);
        if (result === 'held') continue;
        if (result === 'reconcile') {
          const requested = fieldsDigest(JSON.parse(prior).request.fields);
          if (existing.some(c => fieldsDigest(asCertificate(c).fields) === requested)) conflict();
          reconciliations.set(key, prior);
        }
      }
      changes.set(key, JSON.stringify({ serial, digest: receiptDigest }));
    }
    for (const { key, removal } of records.retired ?? []) recordRemoval(key, removal);
    for (const key of records.pending ?? []) {
      if (!rows.has(key)) changes.set(key, JSON.stringify({ pending: true }));
    }
    const certificates = [...union.values()];
    const combined = [...new Map([...rows, ...changes])].map(([key, value]) => ({ key, value }));
    const merged = { certificates, proof, removed: [...exclusions], expectedDid, unfinishedDid: unfinished, ...requests(combined, certificates, exclusions) };
    await verifyRecords(wallet, merged);
    if (state?.stage === 'done') {
      if (!history.saved) changes.set(DID, JSON.stringify({ ...state, network }));
      if (!history.local && !history.imported) changes.set(PROOF, JSON.stringify(proof));
    }
    const marker = proof ? 'did:' + summary.fingerprint + ':' + digest(proof.issuanceTxid + proof.documentTxid)
      : (unfinished ? 'pending:' : 'local:') + summary.fingerprint + (expectedDid ? ':' + expectedDid : '');
    const expected = recordDigest(merged);
    const changed = changes.size || additions.length || missing.length || removals;
    const skippedCards = [...removed.values()];
    const plan: Review = {
      heldRemovals, added: additions.length, addsId, skipped: removed.size, kept: existing.filter(c => !c.isDeleted).length,
      reconciled: reconciliations.size, removals, unfinishedDid: unfinished,
      additions: additions.map(c => ({ serial: c.serialNumber, issuer: c.certifier === subject ? undefined : c.certifier })),
      matchesCurrent: !changed && !heldRemovals.length && !removed.size && expected === summary.digest,
      repairs: repairs + changes.size, paused: merged.pending.length + Number(unfinished),
      token: digest(JSON.stringify([summary.fingerprint, expected, skippedCards, removals, heldRemovals,
        [...reconciliations].map(([k, v]) => [k, digest(v)]), additions.map(c => c.serialNumber),
        missing.map(f => [f.certificateId, f.fieldName]), [...changes.keys()]])),
    };
    if (preview) {
      if (!active()) throw new IdentityFileError('changed');
      return { review: plan, expected, skippedCards };
    }
    if (heldRemovals.length && !mode) throw new IdentityFileError('heldRemoval');
    if (reconciliations.size && !mode) conflict();
    if (mode && (mode.token !== plan.token || mode.reconciled !== plan.reconciled)) throw new IdentityFileError('review');
    if (summary.missingCards?.length && rememberHistory) await rememberHistory(summary);
    if (removals) await db.setKeyValue(REMOVALS, JSON.stringify([...exclusions].sort()), trx);
    for (const card of additions) await db.insertCertificate(card, trx);
    for (const field of missing) await db.insertCertificateField(field, trx);
    for (const [key, prior] of reconciliations) {
      await db.setKeyValue('assert.resolvedRequest.v1.' + digest(key), prior, trx);
    }
    for (const [key, value] of changes) await db.setKeyValue(key, value, trx);
    if (changed || (expectedDid && history.marker !== marker) || (!history.marker && (unfinished || history.imported)) ||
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
  return { summary: { ...summary, review }, did, fileSerials: records.certificates.map(c => c.serialNumber) };
}
