import { expect, it, vi } from 'vitest';
import { nodeSqliteDatabase } from '../storage/sqlite/nodeSqlite.testing';
import { makeJournal, RecoveryPending } from './recoveryJournal';

vi.mock('expo-sqlite', () => ({}));
vi.mock('../../modules/assert-keystore', () => ({}));

it('only the preparing generation can commit, and a stale cleanup cannot erase a decision', async () => {
  const db = nodeSqliteDatabase();
  const id = 'a'.repeat(16);
  const other = 'b'.repeat(16);
  const j = await makeJournal(db);
  expect(await j.read()).toBeNull();
  await j.begin(id, 'preparing');
  await expect(j.begin(other, 'deleting')).rejects.toBeInstanceOf(RecoveryPending);
  await expect(j.commit(other)).rejects.toBeInstanceOf(RecoveryPending);
  await j.commit(id);
  await expect(j.finish({ id, phase: 'preparing' })).rejects.toBeInstanceOf(RecoveryPending);
  const restarted = await makeJournal(db);
  expect(await restarted.read()).toEqual({ id, phase: 'committed' });
  await restarted.finish({ id, phase: 'committed' });
  await restarted.begin(other, 'deleting');
  await expect(j.commit(other)).rejects.toBeInstanceOf(RecoveryPending);
  await restarted.finish({ id: other, phase: 'deleting' });
  await db.closeAsync();
});

it('refuses to recover an unknown decision and keeps it for investigation', async () => {
  const db = nodeSqliteDatabase();
  const j = await makeJournal(db);
  await db.execAsync("INSERT INTO operation VALUES (1, '0123456789abcdef', 'invalid')");
  await expect(j.read()).rejects.toBeInstanceOf(RecoveryPending);
  await expect(j.begin('b'.repeat(16), 'preparing')).rejects.toBeInstanceOf(RecoveryPending);
  await db.closeAsync();
});
