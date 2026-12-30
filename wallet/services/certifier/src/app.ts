import { presentationRoute } from './routes/presentation'
import { certificateStatusRoute } from './routes/certificateStatus'
import { createAuthMiddleware } from '@bsv/auth-express-middleware'
import { KeyDeriver, PrivateKey } from '@bsv/sdk'
import { Services, StorageClient, Wallet, WalletStorageManager } from '@bsv/wallet-toolbox-client'
import express, { type Express, type NextFunction, type Request, type Response } from 'express'
import type * as pkijs from 'pkijs'
import type { ClaimsStore } from './claims'
import { signCertificateRoute } from './routes/signCertificate'
import { setupStatusRoute, verifyRoute } from './routes/verify'
import type { Sponsor } from './sponsor'

export async function makeWallet(chain: 'test' | 'main', storageUrl: string, keyHex: string): Promise<Wallet> {
  const keyDeriver = new KeyDeriver(PrivateKey.fromHex(keyHex))
  const storage = new WalletStorageManager(keyDeriver.identityKey)
  const wallet = new Wallet({ chain, keyDeriver, storage, services: new Services(chain) })
  const client = new StorageClient(wallet, storageUrl)
  await storage.addWalletStorageProvider(client)
  await storage.makeAvailable()
  return wallet
}

export type AppDeps = {
  wallet: Wallet
  sponsor: Sponsor
  claims: ClaimsStore
  /** Parsed once by the caller. server.ts loads them only from CSCA_PEM_PATH. */
  cscas: pkijs.Certificate[]
  chain?: 'test' | 'main'
  issuedPath: string
}

export function buildApp({ wallet, sponsor, claims, cscas, chain, issuedPath }: AppDeps): Express {
  const app = express()
  app.disable('x-powered-by')
  app.use(express.json({ limit: '256kb' }))
  // Liveness for the app's issuer toggle, plus the certifier's public identity key, which a
  // tester's app reads when they set their own certifier. No auth, no other data, nothing logged.
  app.get('/health', async (_req: Request, res: Response) => {
    const { publicKey } = await wallet.getPublicKey({ identityKey: true })
    res.json({ ok: true, identityKey: publicKey })
  })
  // BRC-103 mutual auth on every other route. No logger: the middleware stays silent.
  // No request-logging middleware anywhere: bodies carry PII.
  app.use(createAuthMiddleware({ wallet }))
  app.post('/certificateStatus', certificateStatusRoute({ wallet, issuedPath, chain }))
  app.post('/presentation', presentationRoute({ wallet, issuedPath, chain }))
  app.post('/setupStatus', setupStatusRoute({ sponsor, claims }))
  app.post('/verify', verifyRoute({ sponsor, claims, cscas, now: Date.now }))
  app.post('/signCertificate', signCertificateRoute({ wallet, claims, chain, issuedPath }))
  // Replaces Express's default handler, which prints the error (and body-parser snippets) to stderr.
  app.use((err: { status?: unknown }, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return
    const s = typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500
    res.status(s).json({ error: s === 500 ? 'internal' : 'bad-request' })
  })
  return app
}
