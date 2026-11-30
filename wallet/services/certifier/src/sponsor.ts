import { P2PKH, PublicKey, Random, Utils, type WalletInterface } from '@bsv/sdk'
import { log } from './log'

export const SPONSOR_SATS = 1000
export const DAILY_CAP_SATS = 50_000

/** BRC-29 payment protocol ID ("Simple Authenticated BSV P2PKH Payment Protocol"). */
export const BRC29_PROTOCOL_ID: [2, string] = [2, '3241645161d8']

/**
 * What the holder's wallet needs for `internalizeAction` with protocol 'wallet payment':
 * `tx` is AtomicBEEF, the rest is the BRC-29 paymentRemittance plus the output index.
 */
export type Payment = {
  tx: number[]
  derivationPrefix: string
  derivationSuffix: string
  senderIdentityKey: string
  outputIndex: 0
}

const DAY_MS = 86_400_000

/**
 * Pays SPONSOR_SATS once per identity key per process, at most DAILY_CAP_SATS per UTC day,
 * from the server wallet's default change. Never throws: any failure means no payment.
 */
export class Sponsor {
  private readonly paid = new Set<string>()
  private day = -1
  private spentToday = 0

  constructor(
    private readonly wallet: WalletInterface,
    private readonly now: () => number = Date.now
  ) {}

  async pay(identityKey: string): Promise<Payment | null> {
    const today = Math.floor(this.now() / DAY_MS)
    if (today !== this.day) {
      this.day = today
      this.spentToday = 0
    }
    if (this.paid.has(identityKey)) return null
    if (this.spentToday + SPONSOR_SATS > DAILY_CAP_SATS) {
      log.info('sponsor.cap-reached', { identityKey })
      return null
    }
    // Reserve synchronously so concurrent calls cannot double-pay; release if the payment fails.
    this.paid.add(identityKey)
    this.spentToday += SPONSOR_SATS
    try {
      const payment = await this.send(identityKey)
      log.info('sponsor.paid', { identityKey })
      return payment
    } catch {
      this.paid.delete(identityKey)
      if (this.day === today) this.spentToday -= SPONSOR_SATS
      log.info('sponsor.failed', { identityKey })
      return null
    }
  }

  private async send(holder: string): Promise<Payment> {
    const derivationPrefix = Utils.toBase64(Random(16))
    const derivationSuffix = Utils.toBase64(Random(16))
    const { publicKey } = await this.wallet.getPublicKey({
      protocolID: BRC29_PROTOCOL_ID,
      keyID: `${derivationPrefix} ${derivationSuffix}`,
      counterparty: holder
    })
    const { publicKey: senderIdentityKey } = await this.wallet.getPublicKey({ identityKey: true })
    const { tx } = await this.wallet.createAction({
      description: 'Identity verification sponsorship',
      outputs: [
        {
          satoshis: SPONSOR_SATS,
          lockingScript: new P2PKH().lock(PublicKey.fromString(publicKey).toAddress()).toHex(),
          outputDescription: 'Sponsored holder payment',
          customInstructions: JSON.stringify({ derivationPrefix, derivationSuffix, payee: holder })
        }
      ],
      options: { randomizeOutputs: false, acceptDelayedBroadcast: false }
    })
    if (!tx) throw new Error('no transaction')
    return { tx: Array.from(tx), derivationPrefix, derivationSuffix, senderIdentityKey, outputIndex: 0 }
  }
}
