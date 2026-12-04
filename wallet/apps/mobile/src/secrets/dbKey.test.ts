import { Hash, Utils } from '@bsv/sdk';
import { describe, expect, it } from 'vitest';
import { walletDatabaseKey, walletDatabaseName } from './dbKey';
import { hkdfSha256 } from './hkdf';

describe('walletDatabaseKey', () => {
  it('is HKDF-SHA256(root key, no salt, "assert-wallet-db-v1"), 32 bytes', () => {
    const root = '11'.repeat(32);
    const expected = Utils.toHex(hkdfSha256(Utils.toArray(root, 'hex') as number[], [], 'assert-wallet-db-v1', 32));
    expect(walletDatabaseKey(root)).toBe(expected);
    expect(walletDatabaseKey(root)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('differs for different root keys', () => {
    expect(walletDatabaseKey('11'.repeat(32))).not.toBe(walletDatabaseKey('22'.repeat(32)));
  });
});

describe('walletDatabaseName', () => {
  it('names the file after the chain and a hash of the identity key', () => {
    const id = '02' + 'ab'.repeat(32);
    const h = Utils.toHex(Hash.sha256(Utils.toArray(id, 'utf8'))).slice(0, 16);
    expect(walletDatabaseName('test', id)).toBe(`assert-wallet-test-${h}.db`);
  });
});
