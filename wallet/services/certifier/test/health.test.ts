import { AuthFetch } from '@bsv/sdk'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { registerIssued } from '../src/lifecycle'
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
  const issuedPath = join(mkdtempSync(join(tmpdir(), 'assert-issuer-')), 'issued')
  let server: Server
  let base: string
  let identityKey: string

  beforeAll(async () => {
    const wallet = new FakeWallet().asWallet()
    identityKey = (await wallet.getPublicKey({ identityKey: true })).publicKey
    // buildApp types the toolbox Wallet; the auth middleware only uses its WalletInterface methods.
    const app = buildApp({ wallet: wallet as unknown as Parameters<typeof buildApp>[0]['wallet'], sponsor: new Sponsor(wallet), claims: new ClaimsStore(), cscas: [], chain: 'test', issuedPath })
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

  it('authenticates and pins the issuer for status and replacement requests', async () => {
    const wallet = new FakeWallet().asWallet()
    const { publicKey: holder } = await wallet.getPublicKey({ identityKey: true })
    const serial = Buffer.alloc(32, 9).toString('base64')
    registerIssued({ chain: 'test', issuer: identityKey, issuedPath }, serial, holder)
    const auth = new AuthFetch(wallet)
    const send = async (action: string) => {
      const r = await auth.fetch(base + '/certificateStatus', {
        method: 'POST', expectedIdentityKey: identityKey, requireMutualAuth: true, allowPayments: false,
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, serial, network: 'test' })
      })
      expect(r.status).toBe(200)
      return r.json()
    }
    expect(await send('check')).toEqual({ issuer: identityKey, network: 'test', serial, state: 'issued' })
    expect(await send('pause')).toMatchObject({ state: 'paused' })
    expect(await send('replace')).toMatchObject({ state: 'replacement-requested' })
    expect(await send('check')).toMatchObject({ state: 'replacement-requested' })
    expect(await send('verify')).toMatchObject({ state: 'paused' })
  })

  it('exchanges one status result through the authenticated route without exposing card or wallet IDs', async () => {
    const holder = new FakeWallet().asWallet()
    const requester = new AuthFetch(new FakeWallet().asWallet())
    const serial = Buffer.alloc(32, 7).toString('base64')
    registerIssued({ chain: 'test', issuer: identityKey, issuedPath }, serial,
      (await holder.getPublicKey({ identityKey: true })).publicKey)
    const send = async (client: AuthFetch, action: string, id?: string) => {
      const result = await client.fetch(base + '/presentation', {
        method: 'POST', expectedIdentityKey: identityKey, requireMutualAuth: true, allowPayments: false,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, network: 'test', id, serial: action === 'confirm' ? serial : undefined })
      })
      expect(result.status).toBe(200)
      return result.json()
    }
    const { id } = await send(requester, 'create')
    expect(await send(new AuthFetch(holder), 'confirm', id)).toMatchObject({ state: 'approved', id })
    expect(await send(requester, 'redeem', id)).toEqual({ issuer: identityKey, network: 'test', id, state: 'confirmed' })
    expect((await fetch(base + '/presentation', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'create', network: 'test' }) })).status).toBe(401)
  })

  it('requires authentication for status', async () => {
    const r = await fetch(base + '/certificateStatus', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(r.status).toBe(401)
  })

  it('leaves the other routes behind auth', async () => {
    const r = await fetch(`${base}/verify`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    expect(r.status).toBe(401)
  })
})
