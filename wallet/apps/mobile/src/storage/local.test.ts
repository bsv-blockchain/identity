import { Certificate, createNonce, KeyDeriver, PrivateKey, ProtoWallet, PublicKey, Transaction, Utils, VerifiableCertificate, type WalletInterface } from '@bsv/sdk';
import { Services, Wallet, WalletSigner, WalletStorageManager } from '@bsv/wallet-toolbox-mobile';
import type { SQLiteDatabase } from 'expo-sqlite';
import { certifierClaims, PASSPORT_CERT_TYPE, resumePassportCertificate, withDid, type AuthFetchLike, issueSelfSignedPassportCertificate, localDid, selfSignedClaims, type PassportRead } from 'identity-core';
import {
  DID_PROTOCOL_ID, DID_SUBJECT_KEY_ID, DID_CONTROLLER_KEY_ID, DID_OUTPUT_SATS, issuanceLockingScript,
  documentLockingScript, didFromTxid, buildDidDocument, spendSighash, multisigUnlock, recoverCompletedDid,
} from 'identity-core';
import { describe, expect, it, vi } from 'vitest';
import { DID, PROOF, IMPORT, resolveHistory } from '../recovery/identityHistory';
import { collectRecords, importRecords } from '../recovery/identityRecords';
import { currentRecords, exportIdentity, finishWithAvailableCards, inspectIdentity, restoreIdentity } from '../platform/identityBackup';
import { didStoreForWallet } from '../platform/didStore';
import { forgetIdentityHints, identityIntent, lastCopy, lastInspection, rememberCopy, rememberIntent } from '../platform/identityIntent';
import { digest, makeIdentityFile, readIdentityFile, recordDigest } from '../recovery/identityFile';
import { listPassportCertificates, decryptOwnFields } from '../certificate/decrypt';
import { walletDatabaseName } from '../secrets/dbKey';
import { createWalletMonitor } from '../platform/monitor';
import { inspectDestination, type LegacyDbDeps } from './legacyDb';
import { localDatabaseName, openLocalStorage } from './local';
import { nodeSqliteDatabase } from './sqlite/nodeSqlite.testing';
import { StorageExpoSQLite } from './sqlite/StorageExpoSQLite';

// Use the real wallet, SQL provider and file verification with an isolated
// device store. Only the native unlock/session boundary is simulated.
const device = vi.hoisted(() => ({
  current: undefined as { storage: StorageExpoSQLite; wallet: WalletInterface } | undefined,
  kv: new Map<string, string>(),
  copies: [] as string[],
  broken: false,
}));
vi.mock('../platform/wallet', () => ({
  sessionLocked: () => false,
  withWalletJob: async (job: (wallet: WalletInterface) => Promise<unknown>) => job(device.current!.wallet),
  activeDidStorage: async () => device.current!.storage,
  withIdentityRecords: async (_prompt: string, active: () => boolean, work: (
    wallet: WalletInterface, db: StorageExpoSQLite, active: () => boolean
  ) => Promise<unknown>) => work(device.current!.wallet, device.current!.storage, active),
}));
vi.mock('../platform/keyVault', () => ({
  activeGeneration: async () => 'setup', sealedGet: async () => null, sealedSet: async () => {},
}));
vi.mock('../platform/secureStore', () => ({
  getState: async (k: string) => device.kv.get(k) ?? null,
  setState: async (k: string, v: string) => { device.kv.set(k, v); },
  deleteState: async (k: string) => { device.kv.delete(k); },
}));
vi.mock('../platform/recoveryJournal', () => ({ RecoveryPending: class extends Error {} }));

vi.mock('react-native', () => ({ Platform: { OS: 'android' } }));
vi.mock('../../modules/assert-keystore', () => ({}));
vi.mock('../platform/backupGate', () => ({ backupStatus: async () => 'quiz' }));
vi.mock('expo-file-system', () => ({
  Directory: class {
    createFile(name: string) {
      let raw = '';
      return { name, write(value: string) { raw = value; device.copies.push(value); },
        text: async () => device.broken ? 'short write' : raw };
    }
  },
}));
vi.mock('expo-sqlite', () => ({}));

const READ: PassportRead = {
  firstName: 'Anna María',
  lastName: 'Eriksson',
  birthDate: '1974-08-12',
  expiryDate: '2034-04-15',
  nationality: 'UTO',
  mrz: 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<L898902C36UTO7408122F3404159<<<<<<<<<<<<<<04',
  verification: { securityObject: { sod: 'AAAA' } },
};

async function signedProof(wallet: WalletInterface) {
  const derive = (keyID: string) => ({ protocolID: DID_PROTOCOL_ID, keyID, counterparty: 'self' as const });
  const key = async (id: string) => PublicKey.fromString((await wallet.getPublicKey(derive(id))).publicKey);
  const subject = await key(DID_SUBJECT_KEY_ID);
  const controller = await key(DID_CONTROLLER_KEY_ID);
  const issuance = new Transaction();
  const lock = issuanceLockingScript(subject, controller);
  issuance.addOutput({ lockingScript: lock, satoshis: DID_OUTPUT_SATS });
  const issuanceTxid = issuance.id('hex');
  const doc = JSON.stringify(buildDidDocument(didFromTxid(issuanceTxid), subject));
  const document = new Transaction();
  document.addInput({ sourceTransaction: issuance, sourceOutputIndex: 0, sequence: 0xffffffff });
  document.addOutput({ lockingScript: documentLockingScript(subject, controller, doc), satoshis: DID_OUTPUT_SATS });
  const hashToDirectlySign = spendSighash(document, 0, lock, DID_OUTPUT_SATS);
  const sign = async (id: string) => (await wallet.createSignature({ ...derive(id), hashToDirectlySign })).signature;
  document.inputs[0]!.unlockingScript = multisigUnlock([await sign(DID_SUBJECT_KEY_ID), await sign(DID_CONTROLLER_KEY_ID)]);
  return { first: issuance.toBinary(), second: document.toBinary(), issuanceTxid, documentTxid: document.id('hex') };
}

/** The storage with its native connection swapped for node:sqlite. */
function onDatabase(db: SQLiteDatabase) {
  return (options: ConstructorParameters<typeof StorageExpoSQLite>[0]) =>
    new (class extends StorageExpoSQLite {
      protected override async openDatabase() {
        return db;
      }
    })(options);
}

/** A wallet built the way src/platform/wallet.ts builds one, on local storage. */
async function walletOn(db: SQLiteDatabase, rootKey: PrivateKey): Promise<WalletInterface> {
  const keyDeriver = new KeyDeriver(rootKey);
  const storageManager = new WalletStorageManager(keyDeriver.identityKey);
  const services = new Services('test');
  const wallet = new Wallet(new WalletSigner('test', keyDeriver, storageManager), services);
  await storageManager.addWalletStorageProvider(await openLocalStorage('test', keyDeriver.identityKey, services, DB_KEY, onDatabase(db)));
  return wallet;
}

async function passportCerts(wallet: WalletInterface) {
  const { publicKey: me } = await wallet.getPublicKey({ identityKey: true });
  return (await wallet.listCertificates({ certifiers: [me], types: [PASSPORT_CERT_TYPE] })).certificates;
}

const DB_KEY = 'ab'.repeat(32);

function signingIssuer(issuer: WalletInterface, subject: string, certifier: string) {
  const fetch: AuthFetchLike['fetch'] = async (_url, config) => {
    const { fields, clientNonce } = JSON.parse(String(config?.body));
    const serverNonce = await createNonce(issuer, subject);
    const { hmac } = await issuer.createHmac({
      protocolID: [2, 'certificate issuance'], keyID: serverNonce + clientNonce, counterparty: subject,
      data: Utils.toArray(clientNonce + serverNonce, 'base64'),
    });
    const certificate = new Certificate(PASSPORT_CERT_TYPE, Utils.toBase64(hmac), subject, certifier, 'cd'.repeat(32) + '.0', fields);
    await certificate.sign(issuer);
    return Response.json({ certificate, serverNonce }, { headers: { 'x-bsv-auth-identity-key': certifier } });
  };
  return { fetch: vi.fn(fetch) };
}

describe('openLocalStorage', () => {
  it('refuses to add a second owner or reopen encrypted records on another network', async () => {
    for (const changeNetwork of [true, false]) {
      const db = nodeSqliteDatabase();
      const close = vi.spyOn(db, 'closeAsync');
      const first = PrivateKey.fromRandom().toPublicKey().toString();
      await openLocalStorage('test', first, new Services('test'), DB_KEY, onDatabase(db));
      const network = changeNetwork ? 'main' : 'test';
      const identity = changeNetwork ? first : PrivateKey.fromRandom().toPublicKey().toString();
      await expect(openLocalStorage(network, identity, new Services(network), DB_KEY, onDatabase(db), true))
        .rejects.toThrow('another wallet or network');
      expect(close).toHaveBeenCalledOnce();
    }
  });

  it('names the pre-encryption database one per chain (still needed to migrate it)', () => {
    expect(localDatabaseName('test')).toBe('assert-wallet-test.db');
    expect(localDatabaseName('main')).toBe('assert-wallet-main.db');
  });

  it('opens the per-key database name', async () => {
    const names: string[] = [];
    const key = PrivateKey.fromRandom();
    const keyDeriver = new KeyDeriver(key);
    await openLocalStorage('test', keyDeriver.identityKey, new Services('test'), DB_KEY, (o) => {
      names.push(o.databaseName as string);
      return onDatabase(nodeSqliteDatabase())(o);
    });
    expect(names).toEqual([walletDatabaseName('test', keyDeriver.identityKey)]);
  });

  it('refuses to open the database on a build without SQLCipher', async () => {
    await expect(
      openLocalStorage('test', new KeyDeriver(PrivateKey.fromRandom()).identityKey, new Services('test'), DB_KEY, onDatabase(nodeSqliteDatabase({ sqlcipher: false })))
    ).rejects.toThrow(/SQLCipher/);
  });

  it('issues PRAGMA key first, on the main connection and in every transaction', async () => {
    const db = nodeSqliteDatabase();
    const sql: string[] = [];
    const record = <T extends object>(d: T): T =>
      new Proxy(d, {
        get(t, k, r) {
          const v = Reflect.get(t, k, r);
          if (k === 'execAsync') return (q: string) => (sql.push(q), (v as (q: string) => Promise<void>).call(t, q));
          if (k === 'withExclusiveTransactionAsync') {
            return (task: (txn: unknown) => Promise<void>) =>
              (v as (f: (txn: unknown) => Promise<void>) => Promise<void>).call(t, (txn) => task(record(txn as object)));
          }
          return typeof v === 'function' ? v.bind(t) : v;
        },
      });
    const storage = await openLocalStorage('test', new KeyDeriver(PrivateKey.fromRandom()).identityKey, new Services('test'), DB_KEY, onDatabase(record(db)));
    expect(sql[0]).toBe(`PRAGMA key = "x'${DB_KEY}'"`);
    sql.length = 0;
    await storage.transaction(async () => undefined);
    expect(sql[0]).toBe(`PRAGMA key = "x'${DB_KEY}'"`);
  });

  it('imports one issued certificate and recovers its receipt after reopening the wallet', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    const holder = await walletOn(db, key);
    const subject = (await holder.getPublicKey({ identityKey: true })).publicKey;
    const issuer = new ProtoWallet(PrivateKey.fromRandom()) as unknown as WalletInterface;
    const certifier = (await issuer.getPublicKey({ identityKey: true })).publicKey;
    const proof = await signedProof(holder);
    const state = await recoverCompletedDid(holder, proof);
    const claims = withDid(certifierClaims(READ), state.did);
    const storage = await openLocalStorage('test', subject, new Services('test'), DB_KEY, onDatabase(db));
    const auth = signingIssuer(issuer, subject, certifier);
    const request = (wallet: WalletInterface) => resumePassportCertificate({
      wallet, certifier, storage, auth, claims, url: 'https://cert.example', sod: 'AAAA',
    });
    const [serial, joined] = await Promise.all([request(holder), request(holder)]);
    expect(joined).toBe(serial);
    const reopened = await walletOn(db, key);
    expect(await request(reopened)).toBe(serial);
    expect(auth.fetch).toHaveBeenCalledOnce();
    const { certificates } = await reopened.listCertificates({ certifiers: [certifier], types: [PASSPORT_CERT_TYPE] });
    expect(certificates).toHaveLength(1);
    const certificate = certificates[0]!;
    const { keyringForVerifier } = await reopened.proveCertificate({
      certificate, fieldsToReveal: Object.keys(certificate.fields), verifier: subject,
    });
    const read = VerifiableCertificate.fromCertificate(certificate, keyringForVerifier);
    expect(await read.decryptFields(reopened as unknown as ProtoWallet)).toEqual(claims);

    vi.spyOn(storage, 'didHistory').mockResolvedValue(proof);
    const { records } = await collectRecords(holder, storage, state);
    expect(records.receipts).toHaveLength(1);
    const { raw } = await makeIdentityFile(holder, 'test', records);
    const freshDb = nodeSqliteDatabase();
    const next = await walletOn(freshDb, key);
    const nextStore = await openLocalStorage('test', subject, new Services('test'), DB_KEY, onDatabase(freshDb));
    const remember = vi.fn();
    const before = await freshDb.getAllAsync('SELECT * FROM key_value_store ORDER BY key');
    const rehearsal = await importRecords(next, nextStore, 'test', raw, null, () => true, 'rehearse', remember);
    expect(rehearsal.fileSerials).toEqual([serial]);
    expect(rehearsal.summary.review.added).toBe(1);
    expect(remember).not.toHaveBeenCalled();
    expect(await listPassportCertificates(next)).toEqual([]);
    expect(await freshDb.getAllAsync('SELECT * FROM key_value_store ORDER BY key')).toEqual(before);
    const result = await importRecords(next, nextStore, 'test', raw, null, () => true);
    expect(result.did).toEqual(state);
    expect(await decryptOwnFields(next, (await listPassportCertificates(next))[0]!)).toEqual(claims);
    expect(await resumePassportCertificate({
      wallet: next, certifier, storage: nextStore, auth, claims, url: 'https://cert.example', sod: 'AAAA',
    })).toBe(serial);
    expect(auth.fetch).toHaveBeenCalledOnce();

    const receipt = records.receipts![0]!;
    await freshDb.runAsync('DELETE FROM key_value_store WHERE key = ?', [receipt.key]);
    await expect(resumePassportCertificate({
      wallet: next, certifier, storage: nextStore, auth, claims, url: 'https://cert.example', sod: 'AAAA',
    })).rejects.toMatchObject({ name: 'CertificatePending' });
    expect(auth.fetch).toHaveBeenCalledOnce();
    expect((await collectRecords(next, nextStore, state)).records.pending).toEqual([receipt.key]);
    await importRecords(next, nextStore, 'test', raw, null, () => true);
    expect((await collectRecords(next, nextStore, state)).records.receipts).toEqual([receipt]);

    await freshDb.runAsync('DELETE FROM key_value_store WHERE key IN (?, ?, ?)', [DID, PROOF, IMPORT]);
    await expect(resolveHistory(next, nextStore, 'test')).rejects.toMatchObject({ name: 'DidHistoryPending' });
    const preview = await importRecords(next, nextStore, 'test', raw, null, () => true, 'preview');
    expect(preview.summary.review.repairs).toBeGreaterThan(0);
    expect(await nextStore.getKeyValue(PROOF)).toBeUndefined();
    await importRecords(next, nextStore, 'test', raw, null, () => true, preview.summary.review);
    expect((await resolveHistory(next, nextStore, 'test')).state).toEqual(state);

    await freshDb.execAsync('DELETE FROM certificate_fields; DELETE FROM certificates;');
    const incomplete = await collectRecords(next, nextStore, state);
    expect(incomplete.records.pending).toEqual([receipt.key]);
    expect((await makeIdentityFile(next, 'test', incomplete.records)).summary.pending).toBe(1);
    await importRecords(next, nextStore, 'test', raw, null, () => true);
    expect((await collectRecords(next, nextStore, state)).records.receipts).toEqual([receipt]);

    // An excluded issuer card must not regain its fields or receipt. Retain
    // the duplicate guard even when neither request row survived cleanup.
    const [issued] = await nextStore.findCertificates({ partial: { serialNumber: serial } });
    await nextStore.updateCertificate(issued!.certificateId, { isDeleted: true });
    await freshDb.runAsync('DELETE FROM key_value_store WHERE key IN (?, ?)', [receipt.key, 'guard.' + receipt.key]);
    const localSerial = await issueSelfSignedPassportCertificate(holder, selfSignedClaims(READ, await localDid(holder)));
    const mixed = await makeIdentityFile(holder, 'test', (await collectRecords(holder, storage, state)).records);
    const plan = await importRecords(next, nextStore, 'test', mixed.raw, null, () => true, 'preview');
    expect(plan.summary.review).toMatchObject({ skipped: 1, added: 1, paused: 0 });
    expect(await nextStore.getKeyValue(receipt.key)).toBeUndefined();
    device.current = { wallet: next, storage: nextStore };
    const inspected = await inspectIdentity(mixed.raw, () => true);
    expect(inspected.review).toMatchObject({ skipped: 1, added: 1, paused: 0 });
    expect(await nextStore.getKeyValue(receipt.key)).toBe('{"pending":true}');
    await restoreIdentity(mixed.raw, inspected.review, () => true);
    expect((await listPassportCertificates(next)).map(c => c.serialNumber)).toEqual([localSerial]);
    expect(JSON.parse((await nextStore.getKeyValue(receipt.key))!)).toEqual({ retired: digest(serial) });
    expect((await exportIdentity(() => true)).summary.pending).toBe(0);
    await expect(resumePassportCertificate({
      wallet: next, certifier, storage: nextStore, auth, claims, url: 'https://cert.example', sod: 'AAAA',
    })).rejects.toMatchObject({ name: 'CertificatePending' });
    expect(auth.fetch).toHaveBeenCalledOnce();
  });

  it('holds a self-signed passport certificate the holder can read back', async () => {
    const wallet = await walletOn(nodeSqliteDatabase(), PrivateKey.fromRandom());
    const serial = await issueSelfSignedPassportCertificate(wallet, selfSignedClaims(READ, await localDid(wallet)));

    const certs = await passportCerts(wallet);
    expect(certs.map((c) => c.serialNumber)).toEqual([serial]);

    const { publicKey: me } = await wallet.getPublicKey({ identityKey: true });
    const { keyringForVerifier } = await wallet.proveCertificate({
      certificate: certs[0],
      fieldsToReveal: Object.keys(certs[0].fields),
      verifier: me,
    });
    const fields = await VerifiableCertificate.fromCertificate(certs[0], keyringForVerifier).decryptFields(
      wallet as unknown as ProtoWallet
    );
    expect(fields).toMatchObject({ paResult: 'self-signed', tier: '0', nationality: 'UTO' });
  });

  it('refuses to rebuild missing certificate tables during an existing wallet open', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    await walletOn(db, key);
    await db.execAsync('DROP TABLE certificate_fields; DROP TABLE certificates');
    await expect(walletOn(db, key)).rejects.toThrow();
  });

  it('refuses to rebuild the missing wallet progress table', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    await walletOn(db, key);
    await db.execAsync('DROP TABLE key_value_store');
    await expect(walletOn(db, key)).rejects.toThrow();
  });

  it('finds an interrupted local issuance and refuses ambiguous matches', async () => {
    const db = nodeSqliteDatabase();
    const id = new KeyDeriver(PrivateKey.fromRandom()).identityKey;
    const local = await openLocalStorage('test', id, new Services('test'), DB_KEY, onDatabase(db));
    await new WalletStorageManager(id).addWalletStorageProvider(local);
    const description = 'Create did:bsv identifier 123';
    const txid = 'ab'.repeat(32);
    expect(await local.hasDidActions()).toBe(false);
    const insert = (ref: string) => db.runAsync(
      `INSERT INTO transactions(created_at,updated_at,userId,status,reference,description,txid)
       SELECT '2026-01-01','2026-01-01',userId,'nosend',?,?,? FROM users`, [ref, description, txid]
    );
    await insert('first');
    expect(await local.hasDidActions()).toBe(true);
    expect(await local.didAction('description', description)).toBe(txid);
    expect(await local.didAction('reference', 'first')).toBe(txid);
    await db.execAsync("UPDATE transactions SET status='unsigned'");
    await expect(local.didAction('reference', 'first')).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await expect(local.didHistory()).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await db.execAsync("UPDATE transactions SET description='Publish did:bsv document fixture'");
    await expect(local.recoverDocument('reference', 'first')).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await db.execAsync("UPDATE transactions SET status='failed'");
    expect(await local.didHistory()).toBeNull();
    await db.runAsync("UPDATE transactions SET status='nosend', description=?", [description]);
    await insert('second');
    await expect(local.didAction('description', description)).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await local.destroy();
  });

  it('refuses to register a new owner over disconnected certificates', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    const wallet = await walletOn(db, key);
    await issueSelfSignedPassportCertificate(wallet, selfSignedClaims(READ, await localDid(wallet)));
    await db.execAsync('PRAGMA foreign_keys=OFF; DELETE FROM users');
    expect(await db.getFirstAsync('PRAGMA foreign_key_check')).toBeTruthy();
    await expect(walletOn(db, key)).rejects.toThrow();
  });

  it('checks owner references even on a table without declared foreign keys', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    await walletOn(db, key);
    await db.execAsync('CREATE TABLE legacy(userId INTEGER); INSERT INTO legacy VALUES (999)');
    await expect(walletOn(db, key)).rejects.toThrow();
  });

  it('refuses a truncated file where a registered wallet is expected', async () => {
    const id = new KeyDeriver(PrivateKey.fromRandom()).identityKey;
    await expect(openLocalStorage('test', id, new Services('test'), DB_KEY, onDatabase(nodeSqliteDatabase()),
      true, walletDatabaseName('test', id), true)).rejects.toThrow();
  });

  it('keeps the certificate when the wallet is opened again on the same database', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    const first = await walletOn(db, key);
    const serial = await issueSelfSignedPassportCertificate(first, selfSignedClaims(READ, await localDid(first)));

    const again = await walletOn(db, key);
    expect((await passportCerts(again)).map((c) => c.serialNumber)).toEqual([serial]);
  });

  it('refuses to open another wallet’s existing database', async () => {
    const db = nodeSqliteDatabase();
    const a = await walletOn(db, PrivateKey.fromRandom());
    await issueSelfSignedPassportCertificate(a, selfSignedClaims(READ, await localDid(a)));

    expect(await passportCerts(a)).toHaveLength(1);
    await expect(walletOn(db, PrivateKey.fromRandom())).rejects.toThrow();
  });

  // The phone's Monitor runs this on the storage every few minutes (src/platform/monitor.ts).
  it("runs the Monitor's status review on the trimmed schema", async () => {
    const id = new KeyDeriver(PrivateKey.fromRandom()).identityKey;
    const storage = await openLocalStorage('test', id, new Services('test'), DB_KEY, onDatabase(nodeSqliteDatabase()));
    await expect(storage.reviewStatus({ agedLimit: new Date() })).resolves.toEqual({ log: '' });
  });

  it('runs every default Monitor task on this storage; with no network, only network calls fail', async () => {
    const offline = <T extends object>(o: T): T =>
      new Proxy(o, {
        get(t, k, r) {
          const v = Reflect.get(t, k, r);
          return typeof v === 'function' && k !== 'constructor'
            ? () => {
                throw new Error('offline');
              }
            : v;
        },
      });
    const keyDeriver = new KeyDeriver(PrivateKey.fromRandom());
    const services = offline(new Services('test'));
    const storageManager = new WalletStorageManager(keyDeriver.identityKey);
    await storageManager.addWalletStorageProvider(
      await openLocalStorage('test', keyDeriver.identityKey, services, DB_KEY, onDatabase(nodeSqliteDatabase()))
    );
    const monitor = createWalletMonitor('test', storageManager, services);
    monitor.chaintracks = offline(monitor.chaintracks);
    const errors: string[] = [];
    for (const task of [...monitor._tasks, ...monitor._otherTasks]) {
      try {
        await task.asyncSetup();
        await task.runTask();
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        if (!/offline/.test(message)) errors.push(`${task.name}: ${message}`);
      }
    }
    expect(errors).toEqual([]);
  });
});

it('rejects a second owner during inspection and provider initialization on the same SQLite fixture', async () => {
  const db = nodeSqliteDatabase();
  const services = new Services('test');
  const owner = '02' + 'ab'.repeat(32);
  await openLocalStorage('test', owner, services, DB_KEY, onDatabase(db));
  await db.runAsync(
    "INSERT INTO settings (storageIdentityKey, storageName, chain, dbtype, maxOutputScript, created_at, updated_at) VALUES (?, 'Assert','test','SQLite',1024,'now','now')",
    ['03' + 'cd'.repeat(32)]
  );
  const deps = { exists: () => true, open: async () => ({ ...db, closeAsync: async () => {} }) } as unknown as LegacyDbDeps;
  await expect(inspectDestination('fixture', DB_KEY, owner, 'test', deps)).rejects.toMatchObject({ name: 'FilesUnreadable' });
  await expect(openLocalStorage('test', owner, services, DB_KEY, onDatabase(db))).rejects.toThrow('another wallet or network');
});


describe('offline identity files', () => {
  async function phone(key = PrivateKey.fromRandom()) {
    const db = nodeSqliteDatabase();
    const wallet = await walletOn(db, key);
    const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
    const storage = await openLocalStorage('test', subject, new Services('test'), DB_KEY, onDatabase(db));
    return { wallet, storage, key, db };
  }

  async function fixture() {
    const src = await phone();
    const claims = selfSignedClaims(READ, await localDid(src.wallet));
    const serial = await issueSelfSignedPassportCertificate(src.wallet, claims);
    const { records } = await collectRecords(src.wallet, src.storage, null);
    const { raw } = await makeIdentityFile(src.wallet, 'test', records);
    return { ...src, raw, serial, claims, records };
  }

  async function accept(raw: string) {
    const { review } = await inspectIdentity(raw, () => true);
    return restoreIdentity(raw, review, () => true);
  }

  async function issuedFixture() {
    const src = await fixture();
    const proof = await signedProof(src.wallet);
    const state = await recoverCompletedDid(src.wallet, proof);
    const subject = (await src.wallet.getPublicKey({ identityKey: true })).publicKey;
    const issuer = new ProtoWallet(PrivateKey.fromRandom()) as unknown as WalletInterface;
    const certifier = (await issuer.getPublicKey({ identityKey: true })).publicKey;
    const auth = signingIssuer(issuer, subject, certifier);
    const args = { certifier, auth, claims: withDid(certifierClaims(READ), state.did), url: 'https://cert.example', sod: 'AAAA' };
    const issued = await resumePassportCertificate({ ...src, ...args });
    vi.spyOn(src.storage, 'didHistory').mockResolvedValue(proof);
    device.current = src;
    const older = await exportIdentity(() => true);
    return { src, issued, subject, proof, args, older };
  }

  it('opens the signed card after interrupted setup and an older restore, with the newer file offline', async () => {
    const { src, issued, subject, args, older } = await issuedFixture();
    const retry = { fetch: vi.fn(async () => new Response(null, { status: 409, headers: { 'x-bsv-auth-identity-key': args.certifier } })) };
    const request = (target: Awaited<ReturnType<typeof phone>>) =>
      resumePassportCertificate({ ...target, ...args, auth: retry, sod: 'BBBB' });
    await expect(request(src)).rejects.toMatchObject({ name: 'CertificatePending' });
    const newer = await exportIdentity(() => true);
    const dst = await phone(src.key);
    device.current = dst;
    await rememberIntent(subject, newer.summary, 'setup');
    await accept(older.raw);
    expect(await identityIntent(subject)).toBeNull();
    const reopened = await walletOn(dst.db, src.key);
    const { records } = await currentRecords(reopened);
    expect(records.certificates).toHaveLength(2);
    expect(records.pending).toHaveLength(1);
    const card = (await listPassportCertificates(reopened)).find(c => c.serialNumber === issued)!;
    const fields = await decryptOwnFields(reopened, card);
    expect(await (await didStoreForWallet(reopened)).load()).toMatchObject({ stage: 'done', did: fields.holderDid });
    await expect(request(dst)).rejects.toMatchObject({ name: 'CertificatePending' });
    expect(retry.fetch).toHaveBeenCalledOnce();
  });

  it('repairs an older installation on first read and replays interrupted guard writes without replacing receipts', async () => {
    const { src, subject, older } = await issuedFixture();
    const dst = await phone(src.key);
    device.current = dst;
    await accept(older.raw);
    const [receipt] = await dst.storage.issuanceReceipts();
    const keys = ['ab', 'bc'].map(part => 'assert.issuance.v1.' + part.repeat(32));
    const { records } = await readIdentityFile(src.wallet, 'test', older.raw);
    const file = await makeIdentityFile(src.wallet, 'test', { ...records, pending: keys });
    await rememberIntent(subject, file.summary, 'setup');
    const write = dst.storage.setKeyValue.bind(dst.storage);
    const spy = vi.spyOn(dst.storage, 'setKeyValue').mockImplementation(async (key, value, trx) => {
      await write(key, value, trx);
      if (key === 'guard.' + keys[1]) throw new Error('interrupted');
    });
    await expect(currentRecords(dst.wallet)).rejects.toThrow('interrupted');
    expect(await dst.storage.issuanceReceipts()).toEqual([receipt]);
    spy.mockRestore();
    const reopened = await walletOn(dst.db, src.key);
    expect((await (await didStoreForWallet(reopened)).load())?.stage).toBe('done');
    expect((await currentRecords(reopened)).records.pending?.sort()).toEqual(keys);
    expect(await dst.storage.getKeyValue(receipt!.key)).toBe(receipt!.value);
    expect(await dst.storage.issuanceReceipts()).toHaveLength(3);
  });

  it('keeps an installed card and independently guards and recovers another request', async () => {
    const { src, subject, proof, older, args } = await issuedFixture();
    const dst = await phone(src.key);
    const [row] = await src.storage.findCertificates({ partial: { serialNumber: src.serial } });
    await src.storage.updateCertificate(row!.certificateId, { isDeleted: true });
    const next = { ...args, sod: 'BBBB' };
    const retry = { fetch: vi.fn(async () => new Response(null, { status: 409, headers: { 'x-bsv-auth-identity-key': args.certifier } })) };
    await expect(resumePassportCertificate({ ...src, ...next, auth: retry })).rejects.toMatchObject({ name: 'CertificatePending' });
    const partial = await exportIdentity(() => true);
    const serial = await resumePassportCertificate({ ...src, ...next });
    const complete = await exportIdentity(() => true);
    device.current = dst;
    await accept(older.raw);
    const checked = await inspectIdentity(partial.raw, () => true);
    expect(checked.review.heldRemovals).toEqual([{ serial: src.serial }]);
    await expect(resumePassportCertificate({ ...dst, ...next, auth: retry })).rejects.toMatchObject({ name: 'CertificatePending' });
    expect(retry.fetch).toHaveBeenCalledOnce();
    const { review } = await inspectIdentity(complete.raw, () => true);
    expect(review.added).toBe(1);
    await restoreIdentity(complete.raw, review, () => true);
    expect((await listPassportCertificates(dst.wallet)).map(c => c.serialNumber)).toContain(src.serial);
    expect(await resumePassportCertificate({ ...dst, ...next })).toBe(serial);
    expect(args.auth.fetch).toHaveBeenCalledTimes(2);
    expect(await identityIntent(subject)).toBeNull();
    expect((await currentRecords(dst.wallet)).records.proof).toEqual(proof);
    expect((await lastCopy(subject))?.digest).not.toBe(complete.summary.digest);
    await expect(restoreIdentity(partial.raw, checked.review, () => true)).rejects.toMatchObject({ reason: 'review' });

    // A replacement may have reached the issuer before seeing the partial file.
    const other = await phone(src.key);
    device.current = other;
    await accept(older.raw);
    await expect(resumePassportCertificate({ ...other, ...next, auth: retry })).rejects.toMatchObject({ name: 'CertificatePending' });
    const recovery = await inspectIdentity(complete.raw, () => true);
    expect(recovery.review).toMatchObject({ reconciled: 1, heldRemovals: [{ serial: src.serial }] });
    await restoreIdentity(complete.raw, recovery.review, () => true);
    expect(await resumePassportCertificate({ ...other, ...next })).toBe(serial);
    expect(await listPassportCertificates(other.wallet)).toHaveLength(3);
    expect(args.auth.fetch).toHaveBeenCalledTimes(2);
  }, 20_000);

  it('carries setup exclusions through an older file first and refuses stale review', async () => {
    const src = await fixture();
    const other = await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'Later' });
    device.current = src;
    const older = await exportIdentity(() => true);
    const [row] = await src.storage.findCertificates({ partial: { serialNumber: src.serial } });
    await src.storage.updateCertificate(row!.certificateId, { isDeleted: true });
    const newer = await exportIdentity(() => true);
    const dst = await phone(src.key);
    device.current = dst;
    const stale = await inspectIdentity(older.raw, () => true);
    await rememberIntent(newer.summary.subject, newer.summary, 'setup');
    await expect(restoreIdentity(older.raw, stale.review, () => true)).rejects.toMatchObject({ reason: 'review' });
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(0);
    const review = await accept(older.raw);
    expect(review.review).toMatchObject({ added: 1, skipped: 1, removals: 1, matchesCurrent: false });
    expect(await lastCopy(newer.summary.subject)).toBeNull();
    expect(await identityIntent(newer.summary.subject)).toBeNull();
    expect((await listPassportCertificates(dst.wallet)).map(c => c.serialNumber)).toEqual([other]);
    expect((await exportIdentity(() => true)).summary.digest).toBe(newer.summary.digest);
    expect((await inspectIdentity(newer.raw, () => true)).review.matchesCurrent).toBe(true);
    expect((await inspectIdentity(older.raw, () => true)).review.skipped).toBe(1);
  });

  it('distinguishes deliberate issuer-card removal from missing data across transfer and older reimports', async () => {
    const { src, issued, subject, args, older } = await issuedFixture();
    const [row] = await src.storage.findCertificates({ partial: { serialNumber: issued } });
    await src.storage.updateCertificate(row!.certificateId, { isDeleted: true });
    const latest = await exportIdentity(() => true);
    expect(latest.summary).toMatchObject({ count: 1, removed: 1, pending: 0 });
    expect(latest.raw.startsWith('ASSERT-IDENTITY-4/')).toBe(true);
    await expect(readIdentityFile(src.wallet, 'test', latest.raw.replace('IDENTITY-4', 'IDENTITY-3'))).rejects.toThrow();
    const { records } = await readIdentityFile(src.wallet, 'test', latest.raw);
    const retired = records.retired![0]!;
    expect(retired.removal).toBe(digest(issued));
    await expect(makeIdentityFile(src.wallet, 'test', { ...records, removed: [] })).rejects.toThrow();
    await expect(makeIdentityFile(src.wallet, 'test', { ...records, pending: [retired.key] })).rejects.toThrow();
    // Older builds saved an unlinked pending guard. Only a verified matching
    // receipt and the explicit removal together can explain the missing card.
    const legacy = await makeIdentityFile(src.wallet, 'test', { ...records, retired: undefined, pending: [retired.key] });
    expect(legacy.raw.startsWith('ASSERT-IDENTITY-3/')).toBe(true);
    device.current = await phone(src.key);
    await accept(legacy.raw);
    expect((await exportIdentity(() => true)).summary.pending).toBe(1);
    await accept(older.raw);
    expect((await exportIdentity(() => true)).summary.digest).toBe(latest.summary.digest);
    for (const oldFirst of [false, true]) {
      const dst = await phone(src.key);
      device.current = dst;
      await forgetIdentityHints(subject);
      await rememberIntent(subject, latest.summary, 'setup');
      if (oldFirst) await accept(older.raw);
      expect((await accept(latest.raw)).review.paused).toBe(0);
      expect((await accept(older.raw)).review).toMatchObject({ skipped: 1, paused: 0 });
      expect((await exportIdentity(() => true)).summary.digest).toBe(latest.summary.digest);
      expect((await lastCopy(subject))?.digest).toBe(latest.summary.digest);
      expect(await identityIntent(subject)).toBeNull();
      await expect(resumePassportCertificate({ ...dst, ...args })).rejects.toMatchObject({ name: 'CertificatePending' });
    }
    expect(args.auth.fetch).toHaveBeenCalledOnce();
  }, 20_000);

  it('exports independent cards and keeps the prior ID guard through another transfer', async () => {
    const src = await fixture();
    device.current = src;
    const file = await makeIdentityFile(src.wallet, 'test', { certificates: [], proof: await signedProof(src.wallet) });
    await inspectIdentity(file.raw, () => true);
    const copy = await exportIdentity(() => true);
    expect(copy.summary).toMatchObject({ count: 1, pending: 1, unfinishedDid: true, expectedDid: digest(file.summary.did!) });
    expect((await inspectIdentity(src.raw, () => true)).review.kept).toBe(1);
    await forgetIdentityHints(file.summary.subject);
    const dst = await phone(src.key);
    device.current = dst;
    await accept(copy.raw);
    await forgetIdentityHints(file.summary.subject);
    await expect((await didStoreForWallet(dst.wallet)).load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
    expect((await exportIdentity(() => true)).summary.expectedDid).toBe(copy.summary.expectedDid);
    const other = await makeIdentityFile(src.wallet, 'test', { ...src.records, unfinishedDid: true, expectedDid: 'a'.repeat(64) });
    await expect(inspectIdentity(other.raw, () => true)).rejects.toMatchObject({ reason: 'differentId' });
    await accept(file.raw);
    expect((await exportIdentity(() => true)).summary).toMatchObject({ count: 1, pending: 0, networkId: true });
  });

  it('pauses only the inspected request when the ID is already installed and Done closes review', async () => {
    const src = await fixture();
    const proof = await signedProof(src.wallet);
    const old = await makeIdentityFile(src.wallet, 'test', { ...src.records, proof });
    const dst = await phone(src.key);
    const certifier = PrivateKey.fromRandom().toPublicKey().toString();
    const auth = { fetch: vi.fn(async () => new Response(null, { status: 409, headers: { 'x-bsv-auth-identity-key': certifier } })) };
    const request = (phone: typeof dst, sod = 'AAAA') => resumePassportCertificate({
      ...phone, certifier, auth, claims: withDid(certifierClaims(READ), old.summary.did!), url: 'https://cert.example', sod,
    });
    await expect(request(src)).rejects.toMatchObject({ name: 'CertificatePending' });
    const [row] = await src.storage.issuanceReceipts();
    const partial = await makeIdentityFile(src.wallet, 'test', { ...src.records, proof, pending: [row!.key] });
    device.current = dst;
    await accept(old.raw);
    await inspectIdentity(partial.raw, () => true);
    expect(await dst.storage.getKeyValue(row!.key)).toBe('{"pending":true}');
    expect((await currentRecords(dst.wallet)).records.pending).toEqual([row!.key]);
    await expect(request(dst)).rejects.toMatchObject({ name: 'CertificatePending' });
    expect(auth.fetch).toHaveBeenCalledOnce();
    await expect(request(dst, 'BBBB')).rejects.toMatchObject({ name: 'CertificatePending' });
    expect(auth.fetch).toHaveBeenCalledTimes(2);
  });

  it('requires explicit review and identical claims to reconcile a different pending envelope', async () => {
    const src = await phone();
    const proof = await signedProof(src.wallet);
    const state = await recoverCompletedDid(src.wallet, proof);
    const issuer = new ProtoWallet(PrivateKey.fromRandom()) as unknown as WalletInterface;
    const certifier = (await issuer.getPublicKey({ identityKey: true })).publicKey;
    const subject = (await src.wallet.getPublicKey({ identityKey: true })).publicKey;
    const auth = signingIssuer(issuer, subject, certifier);
    const args = { certifier, claims: withDid(certifierClaims(READ), state.did), url: 'https://cert.example', sod: 'AAAA' };
    const serial = await resumePassportCertificate({ ...src, ...args, auth });
    vi.spyOn(src.storage, 'didHistory').mockResolvedValue(proof);
    const { records } = await collectRecords(src.wallet, src.storage, state);
    const { raw } = await makeIdentityFile(src.wallet, 'test', records);
    const { key } = records.receipts![0]!;
    const rejected = { fetch: async () => new Response(null, { status: 409, headers: { 'x-bsv-auth-identity-key': certifier } }) };
    for (const different of [true, false]) {
      const dst = await phone(src.key);
      device.current = dst;
      const claims = different ? { ...args.claims, surname: 'Other' } : args.claims;
      await expect(resumePassportCertificate({ ...dst, ...args, claims, auth: rejected })).rejects.toMatchObject({ name: 'CertificatePending' });
      const original = await dst.storage.getKeyValue(key);
      if (different) {
        await expect(inspectIdentity(raw, () => true)).rejects.toMatchObject({ reason: 'conflict' });
        expect(await dst.storage.getKeyValue(key)).toBe(original);
        continue;
      }
      const { review } = await inspectIdentity(raw, () => true);
      expect(review.reconciled).toBe(1);
      expect(review.additions).toEqual([{ serial, issuer: certifier }]);
      expect(await dst.storage.getKeyValue(key)).toBe(original);
      await expect(importRecords(dst.wallet, dst.storage, 'test', raw, null, () => true)).rejects.toMatchObject({ reason: 'conflict' });
      await expect(restoreIdentity(raw, { ...review, token: 'stale' }, () => true)).rejects.toMatchObject({ reason: 'review' });
      await restoreIdentity(raw, review, () => true);
      expect(await dst.storage.getKeyValue('assert.resolvedRequest.v1.' + digest(key))).toBe(original);
      expect(await resumePassportCertificate({ ...dst, ...args, auth })).toBe(serial);
      expect(auth.fetch).toHaveBeenCalledOnce();
    }
  });

  it('allows a smaller backup and explicit completion without waiving ID or issuer checks', async () => {
    const src = await fixture();
    await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'Later' });
    const { records } = await collectRecords(src.wallet, src.storage, null);
    const first = await makeIdentityFile(src.wallet, 'test', records);
    const dst = await phone(src.key);
    device.current = dst;
    await rememberIntent(first.summary.subject, first.summary, 'setup');
    await accept(src.raw);
    const partial = await exportIdentity(() => true);
    expect(partial.summary).toMatchObject({ count: 1, pending: 1 });
    expect(partial.summary.missingCards).toHaveLength(1);
    await expect(finishWithAvailableCards('stale', () => true)).rejects.toMatchObject({ reason: 'review' });
    await finishWithAvailableCards(partial.summary.digest, () => true);
    expect(await identityIntent(first.summary.subject)).toBeNull();
    expect((await exportIdentity(() => true)).summary).toMatchObject({ count: 1, pending: 0 });
    const next = await phone(src.key);
    device.current = next;
    await accept(partial.raw);
    const key = 'assert.issuance.v1.' + '7a'.repeat(32);
    const setup = await makeIdentityFile(src.wallet, 'test', { ...records, pending: [key], proof: await signedProof(src.wallet) });
    await rememberIntent(setup.summary.subject, setup.summary, 'setup');
    const before = await currentRecords(next.wallet);
    expect(before.records.missingCards).toHaveLength(1);
    await finishWithAvailableCards(recordDigest(before.records), () => true);
    expect(await next.storage.getKeyValue(key)).toBe('{"pending":true}');
    await expect((await didStoreForWallet(next.wallet)).load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
    expect((await exportIdentity(() => true)).summary).toMatchObject({ count: 1, pending: 2, missingCards: [] });
    await accept(first.raw);
    expect(await listPassportCertificates(next.wallet)).toHaveLength(2);
  });

  it('carries removals through re-export without silently deleting an installed card', async () => {
    const src = await fixture();
    const held = await phone(src.key);
    device.current = held;
    await accept(src.raw);
    device.current = src;
    const [row] = await src.storage.findCertificates({ partial: {} });
    await src.storage.updateCertificate(row!.certificateId, { isDeleted: true });
    const empty = await exportIdentity(() => true);
    expect(empty.summary).toMatchObject({ count: 0, removed: 1 });
    expect(empty.raw.startsWith('ASSERT-IDENTITY-3/')).toBe(true);
    await expect(readIdentityFile(src.wallet, 'test', empty.raw.replace('IDENTITY-3', 'IDENTITY-2'))).rejects.toThrow();
    device.current = held;
    const { review } = await inspectIdentity(empty.raw, () => true);
    expect(review.heldRemovals).toEqual([{ serial: src.serial }]);
    expect(review.matchesCurrent).toBe(false);
    await expect(importRecords(held.wallet, held.storage, 'test', empty.raw, null, () => true))
      .rejects.toMatchObject({ reason: 'heldRemoval' });
    await restoreIdentity(empty.raw, review, () => true);
    expect(await listPassportCertificates(held.wallet)).toHaveLength(1);
    device.current = await phone(src.key);
    await accept(empty.raw);
    const copy = await exportIdentity(() => true);
    device.current = await phone(src.key);
    expect((await accept(copy.raw)).review.removals).toBe(1);
    await expect(inspectIdentity(src.raw, () => true)).rejects.toMatchObject({ reason: 'removed' });
  });

  it('remembers a prior ID after words-first setup and check-only review, without importing anything', async () => {
    const src = await fixture();
    const proof = await signedProof(src.wallet);
    const file = await makeIdentityFile(src.wallet, 'test', { ...src.records, proof });
    const dst = await phone(src.key);
    device.current = dst;
    const checked = await inspectIdentity(file.raw, () => true);
    expect(checked.review.addsId).toBe(true);
    expect(await dst.storage.getKeyValue(DID)).toBeUndefined();
    expect(await dst.storage.getKeyValue(PROOF)).toBeUndefined();
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(0);
    expect(await identityIntent(checked.subject)).toMatchObject({ file: checked.fingerprint });
    expect(await lastCopy(checked.subject)).toBeNull();
    const reopened = await walletOn(dst.db, src.key);
    await expect((await didStoreForWallet(reopened)).load()).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await restoreIdentity(file.raw, checked.review, () => true);
    expect((await (await didStoreForWallet(reopened)).load())?.stage).toBe('done');
    expect(await identityIntent(checked.subject)).toBeNull();
    expect((await lastCopy(checked.subject))?.digest).toBe(checked.digest);
    await inspectIdentity(file.raw, () => true);
    expect(await identityIntent(checked.subject)).toBeNull();
  });

  it('keeps invalid, unrelated and local-only checks from creating an ID reminder', async () => {
    const src = await fixture();
    const dst = await phone(src.key);
    device.current = dst;
    const { subject } = await inspectIdentity(src.raw, () => true);
    const other = await fixture();
    await expect(inspectIdentity(other.raw, () => true)).rejects.toThrow();
    await expect(inspectIdentity('invalid', () => true)).rejects.toThrow();
    expect(await identityIntent(subject)).toBeNull();
    expect(await (await didStoreForWallet(dst.wallet)).load()).toBeNull();
  });

  it('binds exclusions to review and restores only surviving cards, including after deletion cleanup', async () => {
    const src = await fixture();
    const dst = await phone(src.key);
    device.current = dst;
    await importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true);
    const serial = await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'New name' });
    const { records } = await collectRecords(src.wallet, src.storage, null);
    const file = await makeIdentityFile(src.wallet, 'test', records);
    const before = await inspectIdentity(file.raw, () => true);
    const [row] = await dst.storage.findCertificates({ partial: {} });
    await dst.storage.updateCertificate(row!.certificateId, { isDeleted: true });
    await expect(restoreIdentity(file.raw, before.review, () => true)).rejects.toMatchObject({ reason: 'review' });
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(0);
    await rememberIntent(file.summary.subject, file.summary, 'setup');
    const checked = await inspectIdentity(file.raw, () => true);
    expect(checked.review).toMatchObject({ added: 1, skipped: 1, kept: 0, matchesCurrent: false });
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(0);
    await restoreIdentity(file.raw, checked.review, () => true);
    expect((await listPassportCertificates(dst.wallet)).map(c => c.serialNumber)).toEqual([serial]);
    expect(await identityIntent(checked.subject)).toBeNull();
    expect(await lastCopy(checked.subject)).toBeNull();
    await dst.db.execAsync('DELETE FROM certificate_fields; DELETE FROM certificates;');
    const retry = await inspectIdentity(file.raw, () => true);
    expect(retry.review).toMatchObject({ skipped: 1, added: 1 });
    await restoreIdentity(file.raw, retry.review, () => true);
    expect((await listPassportCertificates(dst.wallet)).map(c => c.serialNumber)).toEqual([serial]);
  });

  it('saves only changed complete records to an opted-in folder and retries failed readback', async () => {
    const { changeFolder, homeCheck } = await import('../platform/automaticBackup');
    const { savedFolder, setFolder } = await import('../platform/identityIntent');
    const src = await fixture();
    device.current = src;
    const owner = (await src.wallet.getPublicKey({ identityKey: true })).publicKey;
    await forgetIdentityHints(owner);
    device.copies.length = 0;
    const live = () => true;
    expect(await homeCheck(owner, live)).toBe('saveFile');
    expect(device.copies).toHaveLength(0);
    await changeFolder('content://private', live);
    expect(device.copies).toHaveLength(1);
    expect(device.copies[0]).not.toContain(src.claims.surname);
    expect((await readIdentityFile(src.wallet, 'test', device.copies[0]!)).summary.count).toBe(1);
    const first = await savedFolder(owner);
    expect(first?.digest).toBeDefined();
    await homeCheck(owner, live);
    expect(device.copies).toHaveLength(1);
    await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'New name' });
    await homeCheck(owner, () => false);
    await homeCheck('another wallet', live);
    await setFolder(owner, { ...first!, generation: 'previous' });
    expect(await homeCheck(owner, live)).toBe('folder');
    expect(device.copies).toHaveLength(1);
    await setFolder(owner, first);
    device.broken = true;
    try { expect(await homeCheck(owner, live)).toBe('folder'); } finally { device.broken = false; }
    expect(await savedFolder(owner)).toEqual(first);
    expect((await lastCopy(owner))?.digest).toBe(first?.digest);
    await homeCheck(owner, live);
    expect(device.copies).toHaveLength(3);
    expect((await readIdentityFile(src.wallet, 'test', device.copies[2]!)).summary.count).toBe(2);
    await changeFolder(null, live);
    expect(await savedFolder(owner)).toBeNull();
    await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'Later' });
    expect(await homeCheck(owner, live)).toBe('saveFile');
    expect(device.copies).toHaveLength(3);
    await forgetIdentityHints(owner);
  });

  it('keeps a current backup when checking or merging older, partial or different copies', async () => {
    const src = await fixture();
    device.current = src;
    await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'New name' });
    const { records } = await collectRecords(src.wallet, src.storage, null);
    const file = await makeIdentityFile(src.wallet, 'test', records);
    const current = await inspectIdentity(file.raw, () => true);
    expect(current.review.matchesCurrent).toBe(true);
    const old = await inspectIdentity(src.raw, () => true);
    expect(old.review.matchesCurrent).toBe(false);
    expect(await lastInspection(current.subject)).toEqual({ digest: old.digest, created: old.created, checked: expect.any(Number) });
    await restoreIdentity(src.raw, old.review, () => true);
    await rememberCopy({ ...current, created: current.created - 1000 });
    const partial = await makeIdentityFile(src.wallet, 'test', { ...records, unfinishedDid: true });
    await rememberCopy(partial.summary);
    await inspectIdentity(partial.raw, () => true);
    expect((await lastInspection(current.subject))?.digest).toBe(partial.summary.digest);
    expect(await lastCopy(current.subject)).toEqual({ digest: current.digest, created: current.created, checked: expect.any(Number) });
    await forgetIdentityHints(current.subject);
    expect(await lastCopy(current.subject)).toBeNull();
    expect(await lastInspection(current.subject)).toBeNull();
    expect(await identityIntent(current.subject)).toBeNull();
  });

  it('preflights with only the key, restores on a clean phone and safely repeats import', async () => {
    const { raw, key, claims, serial } = await fixture();
    expect(raw).not.toContain('Eriksson');
    expect(raw).not.toContain(serial);
    const temporary = new ProtoWallet(key) as unknown as WalletInterface;
    expect((await readIdentityFile(temporary, 'test', raw)).summary).toMatchObject({ localId: true, count: 1 });
    const dst = await phone(key);
    for (let i = 0; i < 2; i++) {
      await importRecords(dst.wallet, dst.storage, 'test', raw, null, () => true);
    }
    const cards = await listPassportCertificates(dst.wallet);
    expect(cards.map(c => c.serialNumber)).toEqual([serial]);
    expect(await decryptOwnFields(dst.wallet, cards[0]!)).toEqual(claims);
  });

  it('refuses other wallets, other networks, tampering and malformed signed records', async () => {
    const { raw, wallet, records } = await fixture();
    const other = await phone();
    await expect(importRecords(other.wallet, other.storage, 'test', raw, null, () => true)).rejects.toThrow();
    expect(await listPassportCertificates(other.wallet)).toHaveLength(0);
    await expect(readIdentityFile(wallet, 'main', raw)).rejects.toThrow();
    await expect(readIdentityFile(wallet, 'test', raw.slice(0, -8) + 'AAAAAAAA')).rejects.toThrow();
    records.certificates[0]!.signature = '00';
    await expect(makeIdentityFile(wallet, 'test', records)).rejects.toThrow();
  });

  it('merges newer proofs and cards, keeps earlier cards, and ignores file nonce changes', async () => {
    const src = await fixture();
    const dst = await phone(src.key);
    const apply = (raw: string) => importRecords(dst.wallet, dst.storage, 'test', raw, null, () => true);
    await apply(src.raw);
    const same = await makeIdentityFile(src.wallet, 'test', src.records);
    expect(same.raw).not.toBe(src.raw);
    expect((await apply(same.raw)).summary.review).toMatchObject({ added: 0, kept: 1, repairs: 0 });
    const proof = await signedProof(src.wallet);
    await issueSelfSignedPassportCertificate(src.wallet, { ...src.claims, surname: 'New name' });
    const updated = await collectRecords(src.wallet, src.storage, null);
    const later = await makeIdentityFile(src.wallet, 'test', { ...updated.records, proof });
    const result = await apply(later.raw);
    expect(result.did?.did).toBe(didFromTxid(proof.issuanceTxid));
    expect((await apply(src.raw)).did).toEqual(result.did);
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(2);
    await dst.db.runAsync('DELETE FROM key_value_store WHERE key = ?', [PROOF]);
    await expect(resolveHistory(dst.wallet, dst.storage, 'test')).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await apply(later.raw);
    expect((await resolveHistory(dst.wallet, dst.storage, 'test')).state).toEqual(result.did);
    for (const sealed of [{ ...result.did, did: 'did:bsv:other' }, { ...result.did, network: 'main' }]) {
      await expect(resolveHistory(dst.wallet, dst.storage, 'test', { sealed: JSON.stringify(sealed) }))
        .rejects.toMatchObject({ name: 'DidHistoryPending' });
    }
    await dst.storage.setKeyValue(DID, JSON.stringify({ ...result.did, did: 'did:bsv:other' }));
    await expect(apply(later.raw)).rejects.toMatchObject({ name: 'DidHistoryPending' });
  });

  it('checks the reviewed changes again and repairs only absent fields', async () => {
    const src = await fixture();
    const dst = await phone(src.key);
    const preview = await importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true, 'preview');
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(0);
    await importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true);
    await expect(importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true, preview.summary.review))
      .rejects.toMatchObject({ reason: 'review' });
    await dst.db.runAsync('DELETE FROM certificate_fields WHERE fieldName = ?', ['surname']);
    const result = await importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true);
    expect(result.summary.review.repairs).toBe(1);
    await dst.db.runAsync('UPDATE certificate_fields SET fieldValue = ? WHERE fieldName = ?', ['different', 'surname']);
    await expect(importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true)).rejects.toMatchObject({ reason: 'conflict' });
    const [row] = await dst.storage.findCertificates({ partial: {} });
    await dst.storage.updateCertificate(row!.certificateId, { isDeleted: true });
    await expect(importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true)).rejects.toMatchObject({ reason: 'removed' });
    await dst.db.execAsync('DELETE FROM certificate_fields; DELETE FROM certificates;');
    await expect(importRecords(dst.wallet, dst.storage, 'test', src.raw, null, () => true)).rejects.toMatchObject({ reason: 'removed' });
  });

  it('transfers completed records independently without copying or replacing an unfinished request', async () => {
    const src = await fixture();
    const key = 'assert.issuance.v1.' + '7a'.repeat(32);
    const original = JSON.stringify({ request: { clientNonce: 'private-original-request' } });
    await src.storage.setKeyValue(key, original);
    const { records } = await collectRecords(src.wallet, src.storage, null);
    expect(JSON.stringify(records)).not.toContain('private-original-request');
    const partial = await makeIdentityFile(src.wallet, 'test', records);
    expect(partial.raw.startsWith('ASSERT-IDENTITY-2/')).toBe(true);
    await expect(readIdentityFile(src.wallet, 'test', partial.raw.replace('IDENTITY-2', 'IDENTITY-1'))).rejects.toThrow();
    const dst = await phone(src.key);
    await importRecords(dst.wallet, dst.storage, 'test', partial.raw, null, () => true);
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(1);
    expect(await dst.storage.getKeyValue(key)).toBe('{"pending":true}');
    await expect(resolveHistory(dst.wallet, dst.storage, 'test')).rejects.toMatchObject({ name: 'DidHistoryPending' });
    await importRecords(src.wallet, src.storage, 'test', partial.raw, null, () => true);
    expect(await src.storage.getKeyValue(key)).toBe(original);
  });

  it('rolls back interruption before commit and leaves existing credentials alone', async () => {
    const { raw, wallet, storage, key } = await fixture();
    await expect(importRecords(wallet, storage, 'test', raw, null, () => true)).resolves.toMatchObject({ summary: { review: { added: 0, kept: 1 } } });
    const dst = await phone(key);
    let active = true;
    const interrupted = () => { const result = active; active = false; return result; };
    await expect(importRecords(dst.wallet, dst.storage, 'test', raw, null, interrupted)).rejects.toMatchObject({ reason: 'changed' });
    expect(await listPassportCertificates(dst.wallet)).toHaveLength(0);
    expect(await dst.storage.getKeyValue('assert.identityImport.v1')).toBeUndefined();
    await importRecords(dst.wallet, dst.storage, 'test', raw, null, () => true);
  });
});
