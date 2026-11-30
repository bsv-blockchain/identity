/**
 * Live testnet end-to-end run of the 0.1 flow, without a phone (ruling R21).
 *
 *   pnpm --filter certifier e2e:testnet
 *
 * Fund the certifier wallet first with fund:address and fund:sweep (scripts/fund-*.mjs).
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
import { AuthFetch, PrivateKey, Transaction } from '@bsv/sdk'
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
import { SPONSOR_SATS, Sponsor } from '../src/sponsor'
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
const woc = (txid: string) => `https://test.whatsonchain.com/tx/${txid}`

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

const server = await makeWallet('test', STORAGE_URL, SERVER_KEY)
try {
  const balance = await server.balance()
  if (balance < MIN_SERVER_SATS) {
    console.error(`certifier wallet has ${balance} sats; needs at least ${MIN_SERVER_SATS}.`)
    console.error('Fund it: pnpm --filter certifier fund:address, send testnet coins there, then fund:sweep <address>')
    process.exitCode = 2
  } else {
    await run(server)
    console.log('e2e: ok')
  }
} catch (e) {
  console.error(`e2e: failed: ${e instanceof Error ? e.message : String(e)}`)
  process.exitCode = 1
} finally {
  await server.destroy()
}
