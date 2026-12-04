// Shared code of fund-address.mjs and fund-sweep.mjs. Runs on the operator's machine, never in the server.
//
// Each funding address is a BRC-29 key of the certifier wallet, paid by ourselves (counterparty
// = our own identity key), with a random derivation. The derivation is kept in data/funding.json
// (gitignored) so the sweep can claim the coins: without it the address is unspendable by the
// wallet. Sweeping reads the address's coins from WhatsOnChain, fetches each paying transaction
// as BEEF and internalizes it as a `wallet payment` into default change, where the sponsor pays
// from. Outputs already taken in are recorded in the same file and skipped.
//
// Env (services/certifier/.env): SERVER_PRIVATE_KEY, CHAIN (test|main), WALLET_STORAGE_URL.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { Beef, KeyDeriver, PrivateKey, PublicKey, Random, Utils } from '@bsv/sdk'
import { Services, StorageClient, Wallet, WalletStorageManager } from '@bsv/wallet-toolbox-client'

/** BRC-29 payment protocol; same value as src/sponsor.ts */
const BRC29_PROTOCOL_ID = [2, '3241645161d8']
export const FUNDING_LABEL = 'certifier funding'
export const STORE_PATH = 'data/funding.json'

/** @typedef {'test' | 'main'} Chain */
/** @typedef {{ txid: string, vout: number, sats: number }} Unspent */
/**
 * @typedef {{
 *   addresses: Record<string, { chain: Chain, derivationPrefix: string, derivationSuffix: string, createdAt: string }>,
 *   received: string[]
 * }} Store
 */

/** @returns {{ chain: Chain, storageUrl: string, keyHex: string }} */
export function envConfig() {
  try {
    process.loadEnvFile()
  } catch {
    // no .env: use the process environment
  }
  const chain = process.env.CHAIN || 'test'
  if (chain !== 'test' && chain !== 'main') throw new Error('CHAIN must be test or main')
  const keyHex = process.env.SERVER_PRIVATE_KEY
  if (!keyHex) throw new Error('SERVER_PRIVATE_KEY is not set (services/certifier/.env)')
  return { chain, storageUrl: process.env.WALLET_STORAGE_URL || 'http://localhost:8098', keyHex }
}

/** The certifier wallet, built as src/app.ts makeWallet builds it. */
export async function serverWallet({ chain, storageUrl, keyHex }) {
  const keyDeriver = new KeyDeriver(PrivateKey.fromHex(keyHex))
  const storage = new WalletStorageManager(keyDeriver.identityKey)
  const wallet = new Wallet({ chain, keyDeriver, storage, services: new Services(chain) })
  await storage.addWalletStorageProvider(new StorageClient(wallet, storageUrl))
  await storage.makeAvailable()
  return wallet
}

/** @param {string} path @returns {Store} */
export function readStore(path) {
  if (!existsSync(path)) return { addresses: {}, received: [] }
  return JSON.parse(readFileSync(path, 'utf8'))
}

/** @param {string} path @param {Store} store */
function writeStore(path, store) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify(store, null, 2) + '\n')
}

/**
 * A fresh address of the wallet on `chain`, with its derivation stored for the sweep.
 * @param {import('@bsv/sdk').WalletInterface} wallet @param {Chain} chain @param {string} storePath
 * @returns {Promise<string>}
 */
export async function newFundingAddress(wallet, chain, storePath) {
  const derivationPrefix = Utils.toBase64(Random(16))
  const derivationSuffix = Utils.toBase64(Random(16))
  const { publicKey } = await wallet.getPublicKey({
    protocolID: BRC29_PROTOCOL_ID,
    keyID: `${derivationPrefix} ${derivationSuffix}`,
    counterparty: 'self',
    forSelf: true
  })
  const address = PublicKey.fromString(publicKey).toAddress(chain === 'test' ? 'testnet' : 'mainnet')
  const store = readStore(storePath)
  store.addresses[address] = { chain, derivationPrefix, derivationSuffix, createdAt: new Date().toISOString() }
  writeStore(storePath, store)
  return address
}

const woc = (/** @type {Chain} */ chain) => `https://api.whatsonchain.com/v1/bsv/${chain}`

/** @param {string} url */
async function wocGet(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`WhatsOnChain answered ${res.status} for ${url}`)
  return res
}

/**
 * Confirmed and unconfirmed coins at `address`, minus ones already being spent.
 * @param {string} address @param {Chain} chain @returns {Promise<Unspent[]>}
 */
export async function listUnspent(address, chain) {
  const body = await (await wocGet(`${woc(chain)}/address/${address}/unspent/all`)).json()
  if (body.error) throw new Error(`WhatsOnChain: ${body.error}`)
  return (body.result ?? [])
    .filter((/** @type {any} */ u) => !u.isSpentInMempoolTx)
    .map((/** @type {any} */ u) => ({ txid: u.tx_hash, vout: u.tx_pos, sats: u.value }))
}

/**
 * The transaction as Atomic BEEF, with the ancestry and proofs WhatsOnChain has for it.
 * @param {string} txid @param {Chain} chain @returns {Promise<number[]>}
 */
export async function fetchBeef(txid, chain) {
  const hex = (await (await wocGet(`${woc(chain)}/tx/${txid}/beef`)).text()).trim()
  return Beef.fromString(hex, 'hex').toBinaryAtomic(txid)
}

/**
 * Internalize what was sent to `address` and not taken in before.
 * @param {import('@bsv/sdk').WalletInterface} wallet @param {Chain} chain @param {string} storePath
 * @param {string} address
 * @param {{ listUnspent: (address: string) => Promise<Unspent[]>, getBeef: (txid: string) => Promise<number[]> }} deps
 * @returns {Promise<{ txids: string[], sats: number }>}
 */
export async function sweepAddress(wallet, chain, storePath, address, deps) {
  const entry = readStore(storePath).addresses[address]
  if (!entry) throw new Error(`${address} is not a funding address made by fund-address.mjs (${storePath})`)
  if (entry.chain !== chain) throw new Error(`${address} was made for CHAIN=${entry.chain}, this run is CHAIN=${chain}`)
  const { derivationPrefix, derivationSuffix } = entry
  const { publicKey: senderIdentityKey } = await wallet.getPublicKey({ identityKey: true })

  const known = new Set(readStore(storePath).received)
  /** @type {Map<string, Unspent[]>} */
  const byTx = new Map()
  for (const u of await deps.listUnspent(address)) {
    if (known.has(`${u.txid}.${u.vout}`)) continue
    byTx.set(u.txid, [...(byTx.get(u.txid) ?? []), u])
  }

  let sats = 0
  for (const [txid, outputs] of byTx) {
    const { accepted } = await wallet.internalizeAction({
      tx: await deps.getBeef(txid),
      outputs: outputs.map((u) => ({
        outputIndex: u.vout,
        protocol: 'wallet payment',
        paymentRemittance: { derivationPrefix, derivationSuffix, senderIdentityKey }
      })),
      description: 'Fund the certifier wallet',
      labels: [FUNDING_LABEL]
    })
    if (!accepted) throw new Error(`The wallet has not accepted ${txid}`)
    const store = readStore(storePath)
    store.received.push(...outputs.map((u) => `${u.txid}.${u.vout}`))
    writeStore(storePath, store)
    sats += outputs.reduce((sum, u) => sum + u.sats, 0)
  }
  return { txids: [...byTx.keys()], sats }
}
