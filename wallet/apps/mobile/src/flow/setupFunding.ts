import { Transaction, type WalletInterface } from '@bsv/sdk';
import { createDid, type DidCreationState, type DidStore } from 'identity-core';
import type { StorageExpoSQLite } from '../storage/sqlite/StorageExpoSQLite';
import { acceptedFunding } from './sponsorPayment';

function uncovered(): never {
  throw Object.assign(new Error('Setup cost not covered'), { name: 'SetupNotCovered' });
}

/** Only the exact receipt accepted for this read may fund the first action.
 * The next action uses its change. Derive this again on resume, without
 * treating an arbitrary earlier issuance as permission to use its funds. */
export async function createCoveredDid(
  wallet: WalletInterface,
  store: DidStore,
  storage: Pick<StorageExpoSQLite, 'withSetupFunding' | 'getRawTxOfKnownValidTransaction'>,
  flow: { sponsored: boolean | null; paymentKey?: string },
) {
  if (flow.sponsored !== true) return uncovered();
  const receipt = acceptedFunding(flow.paymentKey) ?? uncovered();
  let changeFrom: string | undefined;
  function checkIssuance(tx: Transaction, issuanceTxid: string) {
    const input = tx.inputs[0];
    if (tx.id('hex') !== issuanceTxid || tx.inputs.length !== 1 || !input ||
        (input.sourceTXID ?? input.sourceTransaction?.id('hex')) !== receipt.txid ||
        input.sourceOutputIndex !== receipt.vout) return uncovered();
    changeFrom = issuanceTxid;
  }
  async function stored(txid: string) {
    const bytes = await storage.getRawTxOfKnownValidTransaction(txid);
    if (!bytes) throw Object.assign(new Error('Missing setup history'), { name: 'DidHistoryPending' });
    return Transaction.fromBinary(bytes);
  }
  async function check(state: DidCreationState | null) {
    if (!state) return;
    if ('issuanceBeef' in state && changeFrom !== state.issuanceTxid) {
      checkIssuance(Transaction.fromAtomicBEEF(state.issuanceBeef), state.issuanceTxid);
    }
    // Before broadcast, also check actions signed by an earlier app version.
    if (state.stage === 'document-signed') {
      if (changeFrom !== state.issuanceTxid) checkIssuance(await stored(state.issuanceTxid), state.issuanceTxid);
      const document = await stored(state.documentTxid);
      if (document.id('hex') !== state.documentTxid || !document.inputs.some(i => i.sourceOutputIndex === 0) ||
          document.inputs.some(i => i.sourceTXID !== state.issuanceTxid)) return uncovered();
    }
  }
  return storage.withSetupFunding(
    output => changeFrom ? output.txid === changeFrom && output.vout > 0
      : output.txid === receipt.txid && output.vout === receipt.vout,
    () => createDid(wallet, {
      ...store,
      async load() {
        const state = await store.load();
        await check(state);
        return state;
      },
      async save(state) {
        await check(state);
        await store.save(state);
      },
    }),
  );
}
