import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { KeyDeriver, PrivateKey, type InternalizeActionArgs } from '@bsv/sdk'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newFundingAddress, readStore, sweepAddress, type Unspent } from '../scripts/funding.mjs'
import { BRC29_PROTOCOL_ID } from '../src/sponsor'
import { FakeWallet } from './fakeWallet'

const root = new PrivateKey(7)
const identityKey = root.toPublicKey().toString()
const TX_A = 'aa'.repeat(32)
const TX_B = 'bb'.repeat(32)

class SweepWallet extends FakeWallet {
  accept = true
  readonly internalizeAction = vi.fn(async (_args: InternalizeActionArgs) => ({ accepted: this.accept }))
}

let wallet: SweepWallet
let storePath: string
beforeEach(() => {
  wallet = new SweepWallet(root)
  storePath = join(mkdtempSync(join(tmpdir(), 'certifier-funding-')), 'funding.json')
})

function deps(unspent: Unspent[]) {
  const beefRequests: string[] = []
  return {
    beefRequests,
    listUnspent: async () => unspent,
    getBeef: async (txid: string) => {
      beefRequests.push(txid)
      return [txid.length]
    }
  }
}

function derivedAddress(address: string, network: 'testnet' | 'mainnet'): string {
  const { derivationPrefix, derivationSuffix } = readStore(storePath).addresses[address]!
  return new KeyDeriver(root)
    .derivePrivateKey(BRC29_PROTOCOL_ID, `${derivationPrefix} ${derivationSuffix}`, identityKey)
    .toAddress(network)
}

describe('newFundingAddress', () => {
  it('is a fresh derived address each time, never the root key address', async () => {
    const a = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    const b = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    expect(a).not.toBe(b)
    expect([a, b]).not.toContain(root.toAddress('testnet'))
  })

  it('uses the address format of the chain', async () => {
    expect(await newFundingAddress(wallet.asWallet(), 'test', storePath)).toMatch(/^[mn]/)
    expect(await newFundingAddress(wallet.asWallet(), 'main', storePath)).toMatch(/^1/)
  })

  it('stores a derivation that unlocks it as a BRC-29 payment from ourselves', async () => {
    const address = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    expect(derivedAddress(address, 'testnet')).toBe(address)
    expect(readStore(storePath).addresses[address]!.chain).toBe('test')
  })
})

describe('sweepAddress', () => {
  it('refuses an address these scripts did not create', async () => {
    await expect(sweepAddress(wallet.asWallet(), 'test', storePath, root.toAddress('testnet'), deps([]))).rejects.toThrow(
      /not a funding address/
    )
  })

  it('refuses an address made for the other chain', async () => {
    const address = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    await expect(sweepAddress(wallet.asWallet(), 'main', storePath, address, deps([]))).rejects.toThrow(/CHAIN=test/)
  })

  it('does nothing when the address holds no coins', async () => {
    const address = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    expect(await sweepAddress(wallet.asWallet(), 'test', storePath, address, deps([]))).toEqual({ txids: [], sats: 0 })
    expect(wallet.internalizeAction).not.toHaveBeenCalled()
  })

  it('internalizes each paying transaction once, with all its outputs to the address', async () => {
    const address = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    const { derivationPrefix, derivationSuffix } = readStore(storePath).addresses[address]!
    const d = deps([
      { txid: TX_A, vout: 0, sats: 1000 },
      { txid: TX_A, vout: 2, sats: 500 },
      { txid: TX_B, vout: 1, sats: 250 }
    ])

    expect(await sweepAddress(wallet.asWallet(), 'test', storePath, address, d)).toEqual({ txids: [TX_A, TX_B], sats: 1750 })

    expect(d.beefRequests).toEqual([TX_A, TX_B])
    expect(wallet.internalizeAction).toHaveBeenCalledTimes(2)
    const first = wallet.internalizeAction.mock.calls[0]![0]
    expect(first.tx).toEqual([TX_A.length])
    expect(first.outputs).toEqual(
      [0, 2].map((outputIndex) => ({
        outputIndex,
        protocol: 'wallet payment',
        paymentRemittance: { derivationPrefix, derivationSuffix, senderIdentityKey: identityKey }
      }))
    )
  })

  it('skips outputs a previous sweep already took in', async () => {
    const address = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    await sweepAddress(wallet.asWallet(), 'test', storePath, address, deps([{ txid: TX_A, vout: 0, sats: 1000 }]))
    wallet.internalizeAction.mockClear()

    const d = deps([
      { txid: TX_A, vout: 0, sats: 1000 },
      { txid: TX_B, vout: 0, sats: 300 }
    ])
    expect(await sweepAddress(wallet.asWallet(), 'test', storePath, address, d)).toEqual({ txids: [TX_B], sats: 300 })
    expect(d.beefRequests).toEqual([TX_B])
  })

  it('throws and records nothing when the wallet refuses a transaction', async () => {
    const address = await newFundingAddress(wallet.asWallet(), 'test', storePath)
    wallet.accept = false
    await expect(
      sweepAddress(wallet.asWallet(), 'test', storePath, address, deps([{ txid: TX_A, vout: 0, sats: 1000 }]))
    ).rejects.toThrow(/not accepted/)
    expect(readStore(storePath).received).toEqual([])
  })
})
