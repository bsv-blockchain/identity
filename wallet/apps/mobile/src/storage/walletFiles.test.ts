import { describe, expect, it, vi } from 'vitest';
import { deleteWalletDatabases, walletDatabaseFiles } from './walletFiles';

vi.mock('expo-sqlite', () => ({}));
vi.mock('expo-file-system', () => ({}));

const NAMES = [
  'assert-wallet-test.db',
  'assert-wallet-test.db-wal',
  'assert-wallet-test-0123456789abcdef.db',
  'assert-wallet-test-0123456789abcdef.db-wal',
  'assert-wallet-test-0123456789abcdef.db-shm',
  'assert-wallet-test-fedcba9876543210.db',
  'assert-wallet-test-fedcba9876543210.db-journal',
  'assert-wallet-main-0123456789abcdef.db',
  'other.db',
  'assert-wallet-test-xyz.db',
];

describe('walletDatabaseFiles', () => {
  it("picks every wallet database of the chain, current, replaced and pre-encryption, with its -wal/-shm/-journal", () => {
    expect(walletDatabaseFiles('test', NAMES)).toEqual(NAMES.slice(0, 7));
  });
});

describe('deleteWalletDatabases', () => {
  it('includes interrupted exports and their sidecars only for the selected network', () => {
    const files = ['assert-wallet-test-0123456789abcdef.db.migrating', 'assert-wallet-test-0123456789abcdef.db.migrating-wal'];
    expect(walletDatabaseFiles('test', [...files, 'unrelated.migrating'])).toEqual(files);
    expect(walletDatabaseFiles('main', files)).toEqual([]);
  });

  it('ignores discarded setup ciphertext until an explicit wipe of its network', async () => {
    const names = ['assert-unused-test-0123456789abcdef.db', 'assert-unused-main-0123456789abcdef.db', 'assert-unused-test-other.db'];
    expect(walletDatabaseFiles('test', names)).toEqual([]);
    const removed: string[] = [];
    await deleteWalletDatabases('test', { list: () => names, remove: async name => void removed.push(name) });
    expect(removed).toEqual([names[0]]);
  });

  it('removes exactly those files', async () => {
    const removed: string[] = [];
    await deleteWalletDatabases('test', { list: () => NAMES, remove: async (n) => void removed.push(n) });
    expect(removed).toEqual(NAMES.slice(0, 7));
  });
});
