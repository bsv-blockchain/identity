import { randomUUID } from 'node:crypto'
import type { Request, Response } from 'express'
import type { WalletInterface } from '@bsv/sdk'
import { certificateStatus, type Registry } from '../lifecycle'

type Pending = { requester: string; issuer: string; network: string; timer: NodeJS.Timeout; expires: number; answer?: { holder: string; serial: string } }
export const lifetime = 120_000

// One queue per issuer process. Restarting it invalidates every outstanding QR.
// Only a matching authenticated requester can retrieve a result, exactly once.
export function presentations(capacity = 1000) {
  const pending = new Map<string, Pending>()
  function drop(id: string) {
    clearTimeout(pending.get(id)?.timer)
    pending.delete(id)
  }
  return (registry: Registry, actor: string, input: unknown, now = Date.now()) => {
    const { network, action, id, serial } = (input ?? {}) as Record<string, unknown>
    if (!registry.chain || registry.chain !== network || !/^0[23][a-f0-9]{64}$/.test(actor)) return
    const reply = (id: string, state: string) => ({ id, issuer: registry.issuer, network, state })
    if (action === 'create') {
      for (const [key, request] of pending) {
        if (now >= request.expires || request.requester === actor) drop(key)
      }
      if (pending.size >= capacity) return
      const key = randomUUID()
      pending.set(key, { requester: actor, issuer: registry.issuer, network: registry.chain, expires: now + lifetime,
        timer: setTimeout(drop, lifetime, key).unref() })
      return reply(key, 'created')
    }
    if (typeof id !== 'string' || id.length !== 36) return
    const request = pending.get(id)
    if (!request || request.issuer !== registry.issuer || request.network !== network || now >= request.expires) return
    if (action === 'confirm') {
      if (request.requester === actor || request.answer || typeof serial !== 'string' ||
          !/^[A-Za-z0-9+/]{43}=$/.test(serial) || certificateStatus(registry, serial, actor, 'check') !== 'issued') return
      request.answer = { holder: actor, serial }
      return reply(id, 'approved')
    }
    if (request.requester !== actor) return
    if (action === 'cancel') {
      drop(id)
      return reply(id, 'cancelled')
    }
    if (action !== 'redeem') return
    if (!request.answer) return reply(id, 'waiting')
    drop(id)
    const answer = request.answer
    if (certificateStatus(registry, answer.serial, answer.holder, 'check') !== 'issued') return
    return reply(id, 'confirmed')
  }
}

export function presentationRoute(deps: { wallet: WalletInterface; issuedPath: string; chain?: 'test' | 'main' }) {
  const submit = presentations()
  return async (req: Request & { auth?: { identityKey: string } }, res: Response) => {
    res.setHeader('Cache-Control', 'no-store')
    const actor = req.auth?.identityKey
    if (!actor) return res.sendStatus(401)
    const { publicKey: issuer } = await deps.wallet.getPublicKey({ identityKey: true })
    const result = submit({ ...deps, issuer }, actor, req.body)
    return result ? res.json(result) : res.sendStatus(400)
  }
}
