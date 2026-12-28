import { LockingScript, PrivateKey, ProtoWallet, Transaction, type CreateActionArgs, type CreateActionResult, type WalletInterface } from '@bsv/sdk'
import { vi } from 'vitest'

export const FAKE_BEEF = [1, 1, 1, 1, 0xde, 0xad]
export const FAKE_TXID = 'ab'.repeat(32)

export function draftPayment(args: CreateActionArgs) {
  const tx = new Transaction()
  for (const output of args.outputs ?? []) {
    tx.addOutput({ lockingScript: LockingScript.fromHex(output.lockingScript), satoshis: output.satoshis })
  }
  return { txid: tx.id('hex'), tx: tx.toAtomicBEEF() }
}

/** ProtoWallet (real key derivation, HMAC, signatures, field decryption) plus a recorded createAction. No network. */
export class FakeWallet extends ProtoWallet {
  readonly createAction = vi.fn(
    async (args: CreateActionArgs): Promise<CreateActionResult> => args.options?.sendWith
      ? { sendWithResults: args.options.sendWith.map(txid => ({ txid, status: 'unproven' })) }
      : args.options?.noSend ? draftPayment(args) : { txid: FAKE_TXID, tx: FAKE_BEEF }
  )

  constructor(key: PrivateKey = PrivateKey.fromRandom()) {
    super(key)
  }

  asWallet(): WalletInterface {
    return this as unknown as WalletInterface
  }
}
