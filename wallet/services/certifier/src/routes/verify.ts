import type { Request, Response } from 'express'
import type { VerifiedClaims } from 'identity-core'
import type { ClaimsStore } from '../claims'
import { log } from '../log'
import { claimsMatchMrz } from '../pa/mrz'
import { verifyPassiveAuth, type PaVerdict } from '../pa/verify'
import type { Payment } from '../sponsor'

export type VerifyDeps = {
  sponsor: { pay(identityKey: string): Promise<Payment | null> }
  claims: ClaimsStore
  cscaPems: string[]
}

type PaFailure = Extract<PaVerdict, { ok: false }>['reason']
export type VerifyBody =
  | { ok: true; payment: Payment | null }
  | { ok: false; reason: PaFailure | 'claims-mismatch' | 'bad-request' | 'unauthenticated' }

export type HandlerResult<B> = { status: number; body: B }

const CLAIM_KEYS: (keyof VerifiedClaims)[] = [
  'givenNames', 'surname', 'birthDate', 'nationality', 'issuingState',
  'documentExpiry', 'tier', 'chipFreshness', 'paResult'
]
const MAX_FIELD = 64

function parseBody(body: unknown): { sodB64: string; mrz: string; claims: VerifiedClaims } | null {
  if (body === null || typeof body !== 'object') return null
  const { sodB64, mrz, claims } = body as Record<string, unknown>
  if (typeof sodB64 !== 'string' || typeof mrz !== 'string' || mrz.length > 200) return null
  if (claims === null || typeof claims !== 'object' || Array.isArray(claims)) return null
  const c = claims as Record<string, unknown>
  const keys = Object.keys(c)
  if (keys.length !== CLAIM_KEYS.length || !CLAIM_KEYS.every((k) => keys.includes(k))) return null
  if (!CLAIM_KEYS.every((k) => typeof c[k] === 'string' && (c[k] as string).length <= MAX_FIELD)) return null
  const out = {} as Record<string, string>
  for (const k of CLAIM_KEYS) out[k] = c[k] as string
  return { sodB64, mrz, claims: out as VerifiedClaims }
}

/** `identityKey` is the BRC-103 authenticated caller (`req.auth.identityKey`). Never logs the body. */
export async function handleVerify(
  deps: VerifyDeps,
  identityKey: string | undefined,
  body: unknown
): Promise<HandlerResult<VerifyBody>> {
  if (!identityKey || identityKey === 'unknown') return { status: 401, body: { ok: false, reason: 'unauthenticated' } }
  const input = parseBody(body)
  if (!input) return { status: 400, body: { ok: false, reason: 'bad-request' } }

  const verdict = await verifyPassiveAuth({ sodB64: input.sodB64, mrz: input.mrz }, deps.cscaPems)
  if (!verdict.ok) {
    log.info(`verify.fail.${verdict.reason}`, { identityKey })
    return { status: 422, body: { ok: false, reason: verdict.reason } }
  }
  if (!claimsMatchMrz(input.claims, input.mrz)) {
    log.info('verify.fail.claims-mismatch', { identityKey })
    return { status: 422, body: { ok: false, reason: 'claims-mismatch' } }
  }

  deps.claims.put(identityKey, input.claims)
  log.info('verify.ok', { identityKey })
  const payment = await deps.sponsor.pay(identityKey)
  return { status: 200, body: { ok: true, payment } }
}

export function verifyRoute(deps: VerifyDeps) {
  return async (req: Request & { auth?: { identityKey: string } }, res: Response): Promise<void> => {
    const r = await handleVerify(deps, req.auth?.identityKey, req.body)
    res.status(r.status).json(r.body)
  }
}
