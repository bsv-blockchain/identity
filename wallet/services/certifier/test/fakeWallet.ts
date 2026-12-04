import { PrivateKey, ProtoWallet, type CreateActionArgs, type CreateActionResult, type WalletInterface } from '@bsv/sdk'
import { vi } from 'vitest'

export const FAKE_BEEF = [1, 1, 1, 1, 0xde, 0xad]
export const FAKE_TXID = 'ab'.repeat(32)

/** ProtoWallet (real key derivation, HMAC, signatures, field decryption) plus a recorded createAction. No network. */
export class FakeWallet extends ProtoWallet {
  readonly createAction = vi.fn(
    async (_args: CreateActionArgs): Promise<CreateActionResult> => ({ txid: FAKE_TXID, tx: FAKE_BEEF })
  )

  constructor(key: PrivateKey = PrivateKey.fromRandom()) {
    super(key)
  }

  asWallet(): WalletInterface {
    return this as unknown as WalletInterface
  }
}
