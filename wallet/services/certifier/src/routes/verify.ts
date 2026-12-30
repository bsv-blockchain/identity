import { createHash } from 'node:crypto'
import type { Request, Response } from 'express'
import type { VerifiedClaims } from 'identity-core'
import type { ClaimsStore } from '../claims'
import { log } from '../log'
import type * as pkijs from 'pkijs'
import { claimsMatchMrz, fullDates, parseTd3 } from '../pa/mrz'
import { verifyPassiveAuthWithCscas, type PaVerdict } from '../pa/verify'
import type { Payment } from '../sponsor'

export type VerifyDeps = {
  sponsor: { pay(identityKey: string, sodDigest: string): Promise<Payment | null>; isPending?(identityKey: string, sodDigest: string): boolean }
  claims: ClaimsStore
  /** Parsed once at startup with `loadCscas`. */
  cscas: pkijs.Certificate[]
  now: () => number
}

type PaFailure = Extract<PaVerdict, { ok: false }>['reason']
export type VerifyBody =
  | { ok: true; payment: Payment | null; paymentPending?: true; requestId?: string }
  | { ok: false; reason: PaFailure | 'document-expired' | 'claims-mismatch' | 'bad-request' | 'unauthenticated' }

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

  const verdict = await verifyPassiveAuthWithCscas({ sodB64: input.sodB64, mrz: input.mrz }, deps.cscas)
  if (!verdict.ok) {
    log.info(`verify.fail.${verdict.reason}`, { identityKey })
    return { status: 422, body: { ok: false, reason: verdict.reason } }
  }
  const now = deps.now()
  const td3 = parseTd3(input.mrz)
  // Expiry is checked only after PA, so a forgery still gets its PA reason (R14).
  if (td3 && fullDates(td3, now).expiryDate < new Date(now).toISOString().slice(0, 10)) {
    log.info('verify.fail.document-expired', { identityKey })
    return { status: 422, body: { ok: false, reason: 'document-expired' } }
  }
  if (!claimsMatchMrz(input.claims, input.mrz, now)) {
    log.info('verify.fail.claims-mismatch', { identityKey })
    return { status: 422, body: { ok: false, reason: 'claims-mismatch' } }
  }

  log.info('verify.ok', { identityKey })
  // PA succeeded, so sodB64 is valid base64.
  const sodDigest = createHash('sha256').update(Buffer.from(input.sodB64.replace(/\s+/g, ''), 'base64')).digest('hex')
  const requestId = deps.claims.put(identityKey, input.claims, sodDigest)
  return checkCost(deps, identityKey, sodDigest, requestId)
}

type CostDeps = Pick<VerifyDeps, 'claims' | 'sponsor'>

async function checkCost(deps: CostDeps, identityKey: string, sodDigest: string, requestId: string): Promise<HandlerResult<VerifyBody>> {
  const payment = await deps.sponsor.pay(identityKey, sodDigest)
  if (!payment && deps.sponsor.isPending?.(identityKey, sodDigest)) {
    return { status: 200, body: { ok: true, payment: null, paymentPending: true, requestId } }
  }
  return { status: 200, body: { ok: true, payment } }
}

export async function handleSetupStatus(deps: CostDeps, identityKey: string | undefined, body: unknown) {
  if (!identityKey || identityKey === 'unknown') return { status: 401, body: { ok: false } }
  const requestId = (body as { requestId?: unknown } | null)?.requestId
  const document = typeof requestId === 'string' && deps.claims.setupDocument(identityKey, requestId)
  if (!document || typeof requestId !== 'string') return { status: 409, body: { ok: false } }
  return checkCost(deps, identityKey, document, requestId)
}

export function setupStatusRoute(deps: CostDeps) {
  return async (req: Request & { auth?: { identityKey: string } }, res: Response): Promise<void> => {
    const r = await handleSetupStatus(deps, req.auth?.identityKey, req.body)
    res.status(r.status).json(r.body)
  }
}

export function verifyRoute(deps: VerifyDeps) {
  return async (req: Request & { auth?: { identityKey: string } }, res: Response): Promise<void> => {
    const r = await handleVerify(deps, req.auth?.identityKey, req.body)
    res.status(r.status).json(r.body)
  }
}
