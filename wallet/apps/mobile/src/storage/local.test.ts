import { KeyDeriver, PrivateKey, VerifiableCertificate, type ProtoWallet, type WalletInterface } from '@bsv/sdk';
import { Services, Wallet, WalletSigner, WalletStorageManager } from '@bsv/wallet-toolbox-mobile';
import type { SQLiteDatabase } from 'expo-sqlite';
import { PASSPORT_CERT_TYPE, issueSelfSignedPassportCertificate, localDid, selfSignedClaims, type PassportRead } from 'identity-core';
import { describe, expect, it, vi } from 'vitest';
import { localDatabaseName, openLocalStorage } from './local';
import { nodeSqliteDatabase } from './sqlite/nodeSqlite.testing';
import { StorageExpoSQLite } from './sqlite/StorageExpoSQLite';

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
  await storageManager.addWalletStorageProvider(await openLocalStorage('test', keyDeriver.identityKey, services, onDatabase(db)));
  return wallet;
}

async function passportCerts(wallet: WalletInterface) {
  const { publicKey: me } = await wallet.getPublicKey({ identityKey: true });
  return (await wallet.listCertificates({ certifiers: [me], types: [PASSPORT_CERT_TYPE] })).certificates;
}

describe('openLocalStorage', () => {
  it('names one database per chain', () => {
    expect(localDatabaseName('test')).toBe('assert-wallet-test.db');
    expect(localDatabaseName('main')).toBe('assert-wallet-main.db');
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

  it('keeps the certificate when the wallet is opened again on the same database', async () => {
    const db = nodeSqliteDatabase();
    const key = PrivateKey.fromRandom();
    const first = await walletOn(db, key);
    const serial = await issueSelfSignedPassportCertificate(first, selfSignedClaims(READ, await localDid(first)));

    const again = await walletOn(db, key);
    expect((await passportCerts(again)).map((c) => c.serialNumber)).toEqual([serial]);
  });

  it('keeps wallets with different keys apart in one database', async () => {
    const db = nodeSqliteDatabase();
    const a = await walletOn(db, PrivateKey.fromRandom());
    await issueSelfSignedPassportCertificate(a, selfSignedClaims(READ, await localDid(a)));

    const b = await walletOn(db, PrivateKey.fromRandom());
    expect(await passportCerts(b)).toEqual([]);
  });
});
