import { beforeEach, describe, expect, it, vi } from 'vitest';
import { inspectDestination, inspectTransferredFiles, previewStorage } from './legacyDb';

const fixture = vi.hoisted(() => ({
  files: new Set<string>(),
  events: [] as string[],
  identity: '02' + 'a'.repeat(64),
  name: 'assert-wallet-test-0123456789abcdef.db',
}));

vi.mock('expo-file-system', () => {
  class Directory {
    uri = 'cache';
    exists = false;
    create() { this.exists = true; }
    delete() {
      fixture.events.push('discard');
      for (const file of fixture.files) if (file.startsWith('cache/')) fixture.files.delete(file);
    }
  }
  class File {
    uri: string;
    constructor(parent: Directory | string, name?: string) {
      this.uri = typeof parent === 'string' ? parent : parent.uri + '/' + name;
    }
    get exists() { return fixture.files.has(this.uri); }
    delete() { fixture.files.delete(this.uri); }
    async copy(destination: File) {
      await new Promise(resolve => setTimeout(resolve, 2));
      fixture.events.push(this.uri.endsWith('-wal') ? 'wal copied' : 'db copied');
      fixture.files.add(destination.uri);
    }
  }
  return { Directory, File, Paths: { cache: { list: () => [] } } };
});

vi.mock('expo-sqlite', () => ({
  defaultDatabaseDirectory: 'file:///original',
  openDatabaseAsync: async (name: string, options: { useNewConnection: boolean }, directory: string) => {
    if (directory === 'cache') {
      expect(options.useNewConnection).toBe(true);
      expect(fixture.files.has('cache/' + name + '-wal')).toBe(true);
    } else {
      expect(name).toMatch(/^assert-preview-/);
      expect(fixture.files.has('file:///original/' + name + '-wal')).toBe(true);
    }
    fixture.events.push('open');
    return {
      execAsync: async () => {},
      getAllAsync: async (q: string) => q.includes('pragma_table_info') ? [] : ['users', 'settings', 'certificates', 'certificate_fields', 'transactions', 'outputs', 'output_baskets', 'proven_txs', 'proven_tx_reqs', 'key_value_store'].map(name => ({ name })),
      getFirstAsync: async (sql: string) => {
        if (sql.includes('foreign_key_check') || sql.includes('identityKey IS NOT')) return null;
        if (sql.includes('cipher_version')) return { cipher_version: '4' };
        if (sql.includes('quick_check')) return { quick_check: 'ok' };
        if (sql.includes('count(*)')) return { n: 1 };
        return { chain: 'test', storageIdentityKey: fixture.identity };
      },
      closeAsync: async () => fixture.events.push('close'),
    };
  },
}));

describe('transferred SQLCipher files', () => {
  beforeEach(() => {
    fixture.events.length = 0;
    fixture.files = new Set(['', '-wal', '-shm'].map(suffix => 'file:///original/' + fixture.name + suffix));
  });

  it.each([true, false])('waits for database and WAL copies and closes before cleanup (match=%s)', async match => {
    const original = new Set(fixture.files);
    const result = inspectTransferredFiles(fixture.name, 'ab'.repeat(32), match ? fixture.identity : 'other', 'test');
    if (match) await expect(result).resolves.toBeUndefined();
    else await expect(result).rejects.toMatchObject({ name: 'FileMismatch' });
    expect(fixture.events).toEqual(['db copied', 'wal copied', 'open', 'close', 'discard']);
    expect(fixture.files).toEqual(original);
  });

  it('checks a normal destination on a separate copy and removes preview sidecars after provider failure', async () => {
    const original = new Set(fixture.files);
    expect(await inspectDestination(fixture.name, 'ab'.repeat(32), fixture.identity, 'test')).toBe(true);
    expect(fixture.files).toEqual(original);
    await expect(previewStorage(fixture.name, async name => {
      expect(name).not.toBe(fixture.name);
      fixture.files.add('file:///original/' + name + '-shm');
      throw new Error('registration failed');
    })).rejects.toThrow('registration failed');
    expect(fixture.files).toEqual(original);
  });

  it('leaves unverified and conflicting files alone', async () => {
    for (const name of ['assert-wallet-test.db', fixture.name + '-journal']) {
      const file = 'file:///original/' + name;
      fixture.files.add(file);
      await expect(inspectTransferredFiles(fixture.name, 'ab'.repeat(32), fixture.identity, 'test'))
        .rejects.toMatchObject({ name: 'FilesUnreadable' });
      expect(fixture.events).toEqual([]);
      fixture.files.delete(file);
    }
  });
});
