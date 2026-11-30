import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createAuthMiddleware } from '@bsv/auth-express-middleware'
import { KeyDeriver, PrivateKey } from '@bsv/sdk'
import { Services, StorageClient, Wallet, WalletStorageManager } from '@bsv/wallet-toolbox-client'
import express, { type NextFunction, type Request, type Response } from 'express'
import { ClaimsStore } from './claims'
import { log } from './log'
import { loadCscas } from './pa/verify'
import { signCertificateRoute } from './routes/signCertificate'
import { verifyRoute } from './routes/verify'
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

async function makeWallet(chain: 'test' | 'main', storageUrl: string, keyHex: string): Promise<Wallet> {
  const keyDeriver = new KeyDeriver(PrivateKey.fromHex(keyHex))
  const storage = new WalletStorageManager(keyDeriver.identityKey)
  const wallet = new Wallet({ chain, keyDeriver, storage, services: new Services(chain) })
  const client = new StorageClient(wallet, storageUrl)
  await storage.addWalletStorageProvider(client)
  await storage.makeAvailable()
  return wallet
}

async function main(): Promise<void> {
  const chain = env('CHAIN', 'test')
  if (chain !== 'test' && chain !== 'main') throw new Error('CHAIN must be test or main')
  const port = Number(env('PORT', '8080'))

  // Fail fast on operator config before touching the network.
  const cscaPem = readFileSync(resolve(env('CSCA_PEM_PATH', './data/masterList.pem')), 'utf8')
  const cscaPems = [cscaPem]
  loadCscas(cscaPems) // throws on a file with no or unparseable CERTIFICATE blocks

  const wallet = await makeWallet(chain, env('WALLET_STORAGE_URL', 'http://localhost:8098'), env('SERVER_PRIVATE_KEY'))
  const { publicKey } = await wallet.getPublicKey({ identityKey: true })

  const claims = new ClaimsStore()
  claims.start()
  const sponsor = new Sponsor(wallet)

  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '256kb' }))
  // BRC-103 mutual auth on every route. No logger: the middleware stays silent.
  // No request-logging middleware anywhere: bodies carry PII.
  app.use(createAuthMiddleware({ wallet }))
  app.post('/verify', verifyRoute({ sponsor, claims, cscaPems }))
  app.post('/signCertificate', signCertificateRoute({ wallet, claims, issuedPath: resolve('data/issued.jsonl') }))
  // Replaces Express's default handler, which prints the error (and body-parser snippets) to stderr.
  app.use((err: { status?: unknown }, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return
    const s = typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500
    res.status(s).json({ error: s === 500 ? 'internal' : 'bad-request' })
  })

  app.listen(port, () => {
    log.info('server.started', { identityKey: publicKey })
  })
}

main().catch((e: unknown) => {
  // Startup errors are operator config / connectivity, never request data.
  console.error(`certifier failed to start: ${e instanceof Error ? e.message : String(e)}`)
  process.exit(1)
})
