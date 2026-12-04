import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { buildApp } from '../src/app'
import { ClaimsStore } from '../src/claims'
import { Sponsor } from '../src/sponsor'
import { FakeWallet } from './fakeWallet'

// The app asks /health whether a certifier is up, before any BRC-103 handshake, and reads its
// identity key from it when a tester sets their own certifier. It must answer without auth, say
// nothing beyond that public key, and leave every other route behind auth.
describe('GET /health', () => {
  let server: Server
  let base: string
  let identityKey: string

  beforeAll(async () => {
    const wallet = new FakeWallet().asWallet()
    identityKey = (await wallet.getPublicKey({ identityKey: true })).publicKey
    // buildApp types the toolbox Wallet; the auth middleware only uses its WalletInterface methods.
    const app = buildApp({ wallet: wallet as unknown as Parameters<typeof buildApp>[0]['wallet'], sponsor: new Sponsor(wallet), claims: new ClaimsStore(), cscas: [], issuedPath: 'unused.jsonl' })
    server = app.listen(0, '127.0.0.1')
    await new Promise((r) => server.once('listening', r))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })

  afterAll(() => {
    server.close()
  })

  it('answers 200 { ok: true, identityKey } without authentication', async () => {
    const r = await fetch(`${base}/health`)
    expect(r.status).toBe(200)
    expect(await r.json()).toEqual({ ok: true, identityKey })
  })

  it('leaves the other routes behind auth', async () => {
    const r = await fetch(`${base}/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(r.status).toBe(401)
  })
})
