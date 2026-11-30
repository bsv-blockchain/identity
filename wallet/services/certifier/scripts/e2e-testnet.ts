/**
 * Live testnet end-to-end run of the 0.1 flow, without a phone (ruling R21).
 *
 *   pnpm --filter certifier e2e:testnet            run the flow
 *   pnpm --filter certifier e2e:testnet address    print the certifier wallet's funding address
 *   pnpm --filter certifier e2e:testnet sweep      internalize testnet coins sent to that address
 *
 * Starts the certifier in-process, trusting only a synthetic CSCA generated here
 * (test/fixtures/makeSod.ts). That CSCA exists only in this process: server.ts loads
 * CSCAs solely from CSCA_PEM_PATH. A fresh holder wallet with a random key then runs the
 * app's identity-core client functions: verifyPassport -> acceptSponsorPayment ->
 * createDid -> acquirePassportCertificate. Prints txids and the certificate serial,
 * never claim values.
 *
 * Needs CHAIN=test, SERVER_PRIVATE_KEY (services/certifier/.env) with testnet funds, and
 * the wallet storage server at WALLET_STORAGE_URL (default http://localhost:8098).
 */
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AuthFetch, Beef, PrivateKey, PublicKey, Transaction, Utils, type WalletInterface } from '@bsv/sdk'
import {
  acceptSponsorPayment,
  acquirePassportCertificate,
  certifierClaims,
  createDid,
  verifyPassport,
  withDid,
  type DidCreationState,
  type DidStore,
  type PassportRead
} from 'identity-core'
import { buildApp, makeWallet } from '../src/app'
import { ClaimsStore } from '../src/claims'
import { loadCscas } from '../src/pa/verify'
import { BRC29_PROTOCOL_ID, SPONSOR_SATS, Sponsor } from '../src/sponsor'
import { makeSod } from '../test/fixtures/makeSod'

try {
  process.loadEnvFile()
} catch {
  // no .env: use the process environment
}

if (process.env.CHAIN !== 'test') {
  console.error('e2e:testnet runs only with CHAIN=test')
  process.exit(1)
}
const STORAGE_URL = process.env.WALLET_STORAGE_URL || 'http://localhost:8098'
const SERVER_KEY = process.env.SERVER_PRIVATE_KEY
if (!SERVER_KEY) {
  console.error('SERVER_PRIVATE_KEY is not set (services/certifier/.env)')
  process.exit(1)
}

/** Sponsorship plus the revocation output and fees. */
const MIN_SERVER_SATS = SPONSOR_SATS + 200
const WOC = 'https://api.whatsonchain.com/v1/bsv/test'
const woc = (txid: string) => `https://test.whatsonchain.com/tx/${txid}`

// Faucet funding, as in StressTest's harness: the faucet pays a plain address that is a BRC-29
// key derived against a public placeholder sender, so internalizeAction with the same
// remittance makes wallet-toolbox accept the output as change.
const EXTERNAL_SENDER = new PrivateKey(1).toPublicKey().toString()
const FUNDING_REMITTANCE = {
  derivationPrefix: Utils.toBase64(Utils.toArray('certifier-funding', 'utf8')),
  derivationSuffix: Utils.toBase64(Utils.toArray('faucet', 'utf8')),
  senderIdentityKey: EXTERNAL_SENDER
}

async function fundingAddress(wallet: WalletInterface): Promise<string> {
  const { publicKey } = await wallet.getPublicKey({
    protocolID: BRC29_PROTOCOL_ID,
    keyID: `${FUNDING_REMITTANCE.derivationPrefix} ${FUNDING_REMITTANCE.derivationSuffix}`,
    counterparty: EXTERNAL_SENDER,
    forSelf: true
  })
  return PublicKey.fromString(publicKey).toAddress('testnet')
}

async function wocGet(path: string): Promise<Response> {
  const res = await fetch(WOC + path, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`WhatsOnChain ${path} -> ${res.status}`)
  return res
}

async function sweep(wallet: WalletInterface): Promise<void> {
  const address = await fundingAddress(wallet)
  const body = (await (await wocGet(`/address/${address}/unspent/all`)).json()) as {
    result?: { tx_hash: string; tx_pos: number; value: number; isSpentInMempoolTx?: boolean }[]
  }
  const held = new Set((await wallet.listOutputs({ basket: 'default', limit: 1000 })).outputs.map((o) => o.outpoint))
  const fresh = (body.result ?? []).filter((u) => u.isSpentInMempoolTx !== true && !held.has(`${u.tx_hash}.${u.tx_pos}`))
  for (const txid of new Set(fresh.map((u) => u.tx_hash))) {
    const beef = Beef.fromString((await (await wocGet(`/tx/${txid}/beef`)).text()).trim(), 'hex')
    const outputs = fresh.filter((u) => u.tx_hash === txid)
    await wallet.internalizeAction({
      tx: beef.toBinaryAtomic(txid),
      outputs: outputs.map((u) => ({ outputIndex: u.tx_pos, protocol: 'wallet payment' as const, paymentRemittance: FUNDING_REMITTANCE })),
      description: 'Certifier testnet funding'
    })
    console.log(`internalized ${txid} (${outputs.reduce((n, u) => n + u.value, 0)} sats)`)
  }
  if (fresh.length === 0) console.log(`nothing new at ${address}`)
}

class MemDidStore implements DidStore {
  private state: DidCreationState | null = null
  async load() {
    return this.state
  }
  async save(s: DidCreationState) {
    this.state = s
  }
}

// ICAO 9303 specimen (Utopia), expiry moved to 2034. Check digits are not re-verified by the
// certifier (the SOD signature covers the MRZ), so the specimen's are kept.
const MRZ = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<' + 'L898902C36UTO7408122F3404159ZE184226B<<<<<10'

async function run(server: Awaited<ReturnType<typeof makeWallet>>): Promise<void> {
  const { sodB64, cscaPem } = await makeSod({ mrz: MRZ })
  const claims = new ClaimsStore()
  claims.start()
  const issuedPath = join(mkdtempSync(join(tmpdir(), 'certifier-e2e-')), 'issued.jsonl')
  const app = buildApp({ wallet: server, sponsor: new Sponsor(server), claims, cscas: loadCscas([cscaPem]), issuedPath })
  const http = app.listen(0, '127.0.0.1')
  await once(http, 'listening')
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`
  const { publicKey: certifierKey } = await server.getPublicKey({ identityKey: true })

  const holder = await makeWallet('test', STORAGE_URL, PrivateKey.fromRandom().toHex())
  try {
    const { publicKey: holderKey } = await holder.getPublicKey({ identityKey: true })
    console.log(`certifier ${certifierKey} at ${url}`)
    console.log(`holder    ${holderKey} (fresh random key)`)

    const read: PassportRead = {
      // As the reader returns them when DG11 is present: not MRZ form. certifierClaims fixes that.
      firstName: 'Anna María',
      lastName: 'Eriksson',
      birthDate: '1974-08-12',
      expiryDate: '2034-04-15',
      nationality: 'UTO',
      mrz: MRZ,
      verification: { securityObject: { sod: sodB64 } }
    }

    const v = await verifyPassport(new AuthFetch(holder), url, read)
    if (!v.ok) throw new Error(`verify failed: ${v.reason}`)
    if (v.payment === null) throw new Error('verify ok but no sponsor payment (server wallet could not pay)')
    console.log(`1. verify ok; sponsor payment tx ${woc(Transaction.fromAtomicBEEF(v.payment.tx).id('hex'))}`)

    await acceptSponsorPayment(holder, v.payment)
    console.log(`2. sponsorship internalized; holder balance ${await holder.balance()} sats`)

    const did = await createDid(holder, new MemDidStore())
    console.log(`3. ${did.did}`)
    console.log(`   issuance ${woc(did.issuanceTxid)}`)
    console.log(`   document ${woc(did.documentTxid)}`)

    const cert = await acquirePassportCertificate(holder, url, certifierKey, withDid(certifierClaims(read), did.did))
    console.log(`4. certificate serial ${cert.serialNumber}`)
    console.log(`   revocation outpoint ${cert.revocationOutpoint} (${woc(cert.revocationOutpoint.split('.')[0]!)})`)
  } finally {
    claims.stop()
    http.close()
    await holder.destroy()
  }
}

const command = process.argv[2] ?? 'run'
const server = await makeWallet('test', STORAGE_URL, SERVER_KEY)
try {
  if (command === 'address') {
    console.log(`funding address: ${await fundingAddress(server)}`)
  } else if (command === 'sweep') {
    await sweep(server)
    console.log(`balance: ${await server.balance()} sats`)
  } else if (command === 'run') {
    const balance = await server.balance()
    if (balance < MIN_SERVER_SATS) {
      console.error(`certifier wallet has ${balance} sats; needs at least ${MIN_SERVER_SATS}.`)
      console.error(`Send testnet coins to ${await fundingAddress(server)}, then run: pnpm --filter certifier e2e:testnet sweep`)
      process.exitCode = 2
    } else {
      await run(server)
      console.log('e2e: ok')
    }
  } else {
    console.error('usage: e2e:testnet [run|address|sweep]')
    process.exitCode = 1
  }
} catch (e) {
  console.error(`e2e: failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 1
} finally {
  await server.destroy()
}
