import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import { recoveryDirectory } from '../../modules/assert-keystore';

// Only an opaque operation id and its decision. No key material or identity data.
// A single conditional SQLite statement is the durable commit point. SecureStore
// holds the corresponding device-only candidate, including the previous alias.
type Phase = 'preparing' | 'committed' | 'deleting';
export type Operation = { id: string; phase: Phase };

export class RecoveryPending extends Error {
  constructor() {
    super('Wallet setup was interrupted. Retry to check the saved wallet before continuing.');
    this.name = 'RecoveryPending';
  }
}

export async function makeJournal(db: SQLiteDatabase) {
  await db.execAsync(`PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    CREATE TABLE IF NOT EXISTS operation (
      slot INTEGER PRIMARY KEY CHECK(slot=1), id TEXT NOT NULL, phase TEXT NOT NULL
    )`);
  async function change(sql: string, params: string[]) {
    const { changes } = await db.runAsync(sql, params);
    if (changes !== 1) throw new RecoveryPending();
  }
  return {
    async read() {
      const row = await db.getFirstAsync<Operation>('SELECT id, phase FROM operation WHERE slot=1');
      if (row && (!/^[a-f0-9]{16}$/.test(row.id) || !['preparing', 'committed', 'deleting'].includes(row.phase))) {
        throw new RecoveryPending();
      }
      return row;
    },
    begin: (id: string, phase: Phase) =>
      change('INSERT OR IGNORE INTO operation(slot,id,phase) VALUES (1,?,?)', [id, phase]),
    cancelBeforeActivation: (id: string) =>
      change("UPDATE operation SET phase='preparing' WHERE slot=1 AND id=? AND phase='committed'", [id]),
    commit: (id: string) =>
      change("UPDATE operation SET phase='committed' WHERE slot=1 AND id=? AND phase='preparing'", [id]),
    finish: ({ id, phase }: Operation) =>
      change('DELETE FROM operation WHERE slot=1 AND id=? AND phase=?', [id, phase]),
  };
}

let db: Promise<Awaited<ReturnType<typeof makeJournal>>> | undefined;

export function journal() {
  db ??= recoveryDirectory().then(directory =>
    openDatabaseAsync('assert-recovery.db', {}, directory)
  ).then(makeJournal).catch((error) => {
    db = undefined;
    throw error;
  });
  return db;
}
