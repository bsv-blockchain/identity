import { Certificate, createNonce, KeyDeriver, PrivateKey, ProtoWallet, Utils, VerifiableCertificate, type WalletInterface } from '@bsv/sdk';
import { Services, Wallet, WalletSigner, WalletStorageManager } from '@bsv/wallet-toolbox-mobile';
import type { SQLiteDatabase } from 'expo-sqlite';
import { certifierClaims, PASSPORT_CERT_TYPE, resumePassportCertificate, withDid, type AuthFetchLike, issueSelfSignedPassportCertificate, localDid, selfSignedClaims, type PassportRead } from 'identity-core';
import { describe, expect, it, vi } from 'vitest';
import { walletDatabaseName } from '../secrets/dbKey';
import { createWalletMonitor } from '../platform/monitor';
import { inspectDestination, type LegacyDbDeps } from './legacyDb';
import { localDatabaseName, openLocalStorage } from './local';
import { nodeSqliteDatabase } from './sqlite/nodeSqlite.testing';
import { StorageExpoSQLite } from './sqlite/StorageExpoSQLite';

vi.mock('expo-file-system', () => ({}));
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
    const claims = withDid(certifierClaims(READ), 'did:bsv:' + '12'.repeat(32));
    const storage = await openLocalStorage('test', subject, new Services('test'), DB_KEY, onDatabase(db));
    let calls = 0;
    const auth: AuthFetchLike = { fetch: async (_url, config) => {
      calls++;
      const { fields, clientNonce } = JSON.parse(String(config?.body));
      const serverNonce = await createNonce(issuer, subject);
      const { hmac } = await issuer.createHmac({
        protocolID: [2, 'certificate issuance'], keyID: serverNonce + clientNonce, counterparty: subject,
        data: Utils.toArray(clientNonce + serverNonce, 'base64'),
      });
      const certificate = new Certificate(PASSPORT_CERT_TYPE, Utils.toBase64(hmac), subject, certifier, 'cd'.repeat(32) + '.0', fields);
      await certificate.sign(issuer);
      return Response.json({ certificate, serverNonce }, { headers: { 'x-bsv-auth-identity-key': certifier } });
    } };
    const request = (wallet: WalletInterface) => resumePassportCertificate({
      wallet, certifier, storage, auth, claims, url: 'https://cert.example', sod: 'AAAA',
    });
    const [serial, joined] = await Promise.all([request(holder), request(holder)]);
    expect(joined).toBe(serial);
    const reopened = await walletOn(db, key);
    expect(await request(reopened)).toBe(serial);
    expect(calls).toBe(1);
    const { certificates } = await reopened.listCertificates({ certifiers: [certifier], types: [PASSPORT_CERT_TYPE] });
    expect(certificates).toHaveLength(1);
    const certificate = certificates[0]!;
    const { keyringForVerifier } = await reopened.proveCertificate({
      certificate, fieldsToReveal: Object.keys(certificate.fields), verifier: subject,
    });
    const read = VerifiableCertificate.fromCertificate(certificate, keyringForVerifier);
    expect(await read.decryptFields(reopened as unknown as ProtoWallet)).toEqual(claims);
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
