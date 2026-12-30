import type { AuthFetch, WalletCertificate, WalletInterface } from '@bsv/sdk'
import { PASSPORT_CERT_TYPE, claimsFromRead } from '../credentials/passportCert'
import type { PassportClaims, PassportRead, VerifiedClaims } from '../credentials/passportCert'

/** The part of `@bsv/sdk`'s AuthFetch (BRC-103 mutual auth) the client uses. */
export type AuthFetchLike = Pick<AuthFetch, 'fetch'>

/** BRC-29 sponsor payment from the certifier's `/verify`, ready for `internalizeAction`. */
export type SponsorPayment = {
  tx: number[]
  derivationPrefix: string
  derivationSuffix: string
  senderIdentityKey: string
  outputIndex: number
}

/** `/verify` 422 reasons (services/certifier), plus `server-error` for any other failed response. */
export type VerifyReason =
  | 'sod-unparseable'
  | 'signature-invalid'
  | 'algorithm-unsupported'
  | 'issuer-not-established'
  | 'dg1-mismatch'
  | 'document-expired'
  | 'claims-mismatch'
  | 'server-error'

/** Everything the verify step can end with: a `/verify` reason, or `unreachable` for {@link CertifierUnreachable}. */
export type VerifyFailureReason = VerifyReason | 'unreachable'

export type VerifyResult = { ok: true; payment: SponsorPayment | null; paymentPending?: true; requestId?: string } | { ok: false; reason: string }

/** The certifier could not be reached (network failure, timeout, or the authenticated session failed). */
export class CertifierUnreachable extends Error {
  constructor(options?: { cause?: unknown }) {
    super('The certifier could not be reached', options)
    this.name = 'CertifierUnreachable'
  }
}

const TD3_LENGTH = 88

/**
 * Claims in the form the certifier compares against the MRZ. The reader's names
 * are upgraded from DG11 when the chip has it, and DG11 may hold lowercase,
 * diacritics or punctuation the MRZ comparison rejects, so names are taken from
 * the MRZ name field instead (`<` fillers become spaces). Nationality loses its
 * `<` fillers (`D<<` -> `D`), as issuingState does. Line breaks in the MRZ
 * (jmrtd returns the TD3 rows on separate lines) are removed.
 */
export function certifierClaims(read: PassportRead): VerifiedClaims {
  const mrz = read.mrz.replace(/\s+/g, '')
  const nationality = read.nationality.replace(/</g, '')
  if (mrz.length !== TD3_LENGTH) return claimsFromRead({ ...read, mrz, nationality })
  const nameField = mrz.slice(5, 44)
  const sep = nameField.indexOf('<<')
  const clean = (s: string): string => s.replace(/</g, ' ').trim()
  return claimsFromRead({
    ...read,
    mrz,
    nationality,
    lastName: clean(sep < 0 ? nameField : nameField.slice(0, sep)),
    firstName: sep < 0 ? '' : clean(nameField.slice(sep + 2))
  })
}

/**
 * POST `{ sodB64, mrz, claims }` to `<url>/verify` over BRC-103.
 * @throws CertifierUnreachable when the request itself fails.
 */
export async function verifyPassport(authFetch: AuthFetchLike, url: string, read: PassportRead): Promise<VerifyResult> {
  const sodB64 = read.verification.securityObject?.sod
  if (sodB64 === undefined || sodB64 === '') return { ok: false, reason: 'sod-unparseable' }
  const body = { sodB64, mrz: read.mrz.replace(/\s+/g, ''), claims: certifierClaims(read) }

  return checkSetup(authFetch, url, 'verify', body)
}

/** Recheck only an existing verified request. Never resend passport data on a timer. */
export async function setupStatus(authFetch: AuthFetchLike, url: string, requestId: string) {
  return checkSetup(authFetch, url, 'setupStatus', { requestId })
}

async function checkSetup(authFetch: AuthFetchLike, url: string, path: 'verify' | 'setupStatus', body: unknown): Promise<VerifyResult> {
  let res: Response
  try {
    res = await authFetch.fetch(`${url.replace(/\/+$/, '')}/${path}`, {
      allowPayments: false,
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    })
  } catch (cause) {
    throw new CertifierUnreachable({ cause })
  }

  const json = (await res.json().catch(() => null)) as { ok?: unknown; reason?: unknown; payment?: unknown; paymentPending?: unknown; requestId?: unknown } | null
  if (res.status === 200 && json?.ok === true) {
    if (json.paymentPending === true) {
      const requestId = typeof json.requestId === 'string' && /^[a-f0-9-]{36}$/i.test(json.requestId) ? json.requestId : undefined
      return { ok: true, payment: null, paymentPending: true, ...(requestId ? { requestId } : {}) }
    }
    return { ok: true, payment: (json.payment ?? null) as SponsorPayment | null }
  }
  if (path === 'setupStatus' && res.status === 409) return { ok: false, reason: 'setup-expired' }
  if (res.status === 422 && json?.ok === false && typeof json.reason === 'string') {
    return { ok: false, reason: json.reason }
  }
  return { ok: false, reason: 'server-error' }
}

/** Accept the certifier's sponsorship into the holder wallet (BRC-29 `wallet payment`). */
export async function acceptSponsorPayment(wallet: WalletInterface, payment: SponsorPayment): Promise<void> {
  const result = await wallet.internalizeAction({
    tx: payment.tx,
    outputs: [{
      outputIndex: payment.outputIndex,
      protocol: 'wallet payment',
      paymentRemittance: {
        derivationPrefix: payment.derivationPrefix,
        derivationSuffix: payment.derivationSuffix,
        senderIdentityKey: payment.senderIdentityKey
      }
    }],
    description: 'DID sponsorship'
  })
  if (result?.accepted !== true) throw new Error('Wallet did not acknowledge the sponsorship payment')
}

/** BRC-53 issuance of the tier-1 passport certificate; `claims` go to the certifier as the fields, unchanged. */
export async function acquirePassportCertificate(
  wallet: WalletInterface,
  url: string,
  certifierKey: string,
  claims: PassportClaims
): Promise<WalletCertificate> {
  return await wallet.acquireCertificate({
    type: PASSPORT_CERT_TYPE,
    certifier: certifierKey,
    acquisitionProtocol: 'issuance',
    certifierUrl: url,
    fields: claims
  })
}

/** `chip`: read the chip again. `verify`: send the same read again. `none`: no retry helps. */
export type VerifyRetry = 'chip' | 'verify' | 'none'

/** Plain-language message for a failed verify step. Never calls the document forged. */
export function verifyFailureMessage(reason: string): { title: string; retry: VerifyRetry } {
  switch (reason as VerifyFailureReason) {
    case 'sod-unparseable':
      return { title: "We couldn't read your passport's security data", retry: 'chip' }
    case 'signature-invalid':
      return { title: "Your passport's digital signature didn't check out", retry: 'chip' }
    case 'algorithm-unsupported':
      return { title: "We can't check passports from this issuer yet", retry: 'none' }
    case 'issuer-not-established':
      return { title: "We couldn't confirm the country that issued this passport", retry: 'none' }
    case 'dg1-mismatch':
      return { title: "The details on the chip didn't match its signature", retry: 'chip' }
    case 'document-expired':
      return { title: 'This passport has expired', retry: 'none' }
    case 'claims-mismatch':
      return { title: "The details we read didn't match your passport", retry: 'chip' }
    case 'server-error':
      return { title: 'Something went wrong on our side', retry: 'verify' }
    case 'unreachable':
      return { title: "We couldn't reach the verification service", retry: 'verify' }
    default:
      return { title: "We couldn't verify this passport", retry: 'none' }
  }
}
