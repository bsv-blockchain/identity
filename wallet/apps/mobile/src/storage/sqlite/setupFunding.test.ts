import { describe, expect, it, vi } from 'vitest';
import { StorageExpoSQLite } from './StorageExpoSQLite';

vi.mock('expo-sqlite', () => ({}));

describe('ID setup funding in the wallet storage provider', () => {
  it('scopes planner and legacy selection, rejects overlap and releases the filter on failure', async () => {
    const db = Object.create(StorageExpoSQLite.prototype) as StorageExpoSQLite;
    const change = {
      type: 'P2PKH', change: true, providedBy: 'storage', purpose: 'change', spendable: true,
      derivationPrefix: 'prefix', derivationSuffix: 'suffix', vout: 0,
    };
    const personal = { ...change, transactionId: 1, outputId: 1, txid: 'personal', satoshis: 50 };
    const covered = { ...change, transactionId: 2, outputId: 2, txid: 'service', satoshis: 1000 };
    const updateOutput = vi.fn();
    Object.assign(db, {
      findOutputs: async () => [personal, covered],
      findReservedActionBatchOutputIds: async () => [],
      findTransactionStatusesByIds: async () => new Map(),
      updateOutput,
    });

    const plan = () => db.findAvailableManagedChangeInputCandidates(1, 1, false);
    expect(await plan()).toHaveLength(2);
    await expect(db.withSetupFunding(o => o.txid === 'service', async () => {
      await expect(db.withSetupFunding(() => true, async () => null)).rejects.toThrow('already in progress');
      expect((await plan()).map(o => o.txid)).toEqual(['service']);
      expect(await db.countChangeInputs(1, 1, false)).toBe(1);
      expect(await db.allocateChangeInput(1, 1, 50, 50, false, 5)).toEqual(covered);
      expect(updateOutput).toHaveBeenCalledWith(2, { spendable: false, spentBy: 5 });
      throw new Error('interrupted setup');
    })).rejects.toThrow('interrupted setup');
    expect(await plan()).toHaveLength(2);
  });
});
