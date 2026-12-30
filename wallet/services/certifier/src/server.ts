import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { buildApp, makeWallet } from './app'
import { ClaimsStore } from './claims'
import { log } from './log'
import { assertCscasForChain } from './pa/chain'
import { loadCscas } from './pa/verify'
import { Sponsor } from './sponsor'

try {
  process.loadEnvFile()
} catch {
  // no .env: use the process environment
}

function env(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback
  if (v === undefined || v === '') throw new Error(`missing env ${name}`)
  return v
}

async function main(): Promise<void> {
  const chain = env('CHAIN', 'test')
  if (chain !== 'test' && chain !== 'main') throw new Error('CHAIN must be test or main')
  const port = Number(env('PORT', '8080'))

  // Fail fast on operator config before touching the network.
  const cscaPem = readFileSync(resolve(env('CSCA_PEM_PATH', './data/masterList.pem')), 'utf8')
  const cscas = loadCscas([cscaPem]) // throws on a file with no or unparseable CERTIFICATE blocks
  assertCscasForChain(chain, cscas)

  const wallet = await makeWallet(chain, env('WALLET_STORAGE_URL', 'http://localhost:8098'), env('SERVER_PRIVATE_KEY'))
  const { publicKey } = await wallet.getPublicKey({ identityKey: true })

  const claims = new ClaimsStore()
  claims.start()
  const sponsor = new Sponsor(wallet, Date.now, resolve('data', `sponsorship-${chain}-${publicKey}.jsonl`))

  const app = buildApp({ wallet, sponsor, claims, cscas, chain, issuedPath: resolve('data/issued.jsonl') })

  // Express 5 passes listen errors (EADDRINUSE, ...) to this callback instead of throwing.
  app.listen(port, (err?: Error) => {
    if (err) {
      console.error(`certifier failed to start: ${err.message}`)
      process.exit(1)
    }
    log.info('server.started', { identityKey: publicKey })
  })
}

main().catch((e: unknown) => {
  // Startup errors are operator config / connectivity, never request data.
  console.error(`certifier failed to start: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
})
