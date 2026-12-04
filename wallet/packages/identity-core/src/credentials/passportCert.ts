import { Hash, Utils } from '@bsv/sdk'
import { isValidDid } from '../did/scripts'

export const PASSPORT_CERT_TYPE: string = Utils.toBase64(
  Hash.sha256(Utils.toArray('assert/passport-tier1/v0', 'utf8'))
)

/** Structural subset of the NFC reader result (core must not import the Expo reader). Dates YYYY-MM-DD. */
export type PassportRead = {
  firstName: string
  lastName: string
  birthDate: string
  expiryDate: string
  nationality: string
  mrz: string
  verification: { securityObject?: { sod: string } }
}

export type PassportClaims = {
  givenNames: string
  surname: string
  birthDate: string
  nationality: string
  issuingState: string
  documentExpiry: string
  tier: '1'
  chipFreshness: 'none'
  paResult: 'passive-authentication-passed'
  holderDid: string
}

export type VerifiedClaims = Omit<PassportClaims, 'holderDid'>

export function claimsFromRead(read: PassportRead): VerifiedClaims {
  return {
    givenNames: read.firstName,
    surname: read.lastName,
    birthDate: read.birthDate,
    nationality: read.nationality,
    issuingState: read.mrz.slice(2, 5).replace(/</g, ''),
    documentExpiry: read.expiryDate,
    tier: '1',
    chipFreshness: 'none',
    paResult: 'passive-authentication-passed'
  }
}

export function withDid(claims: VerifiedClaims, did: string): PassportClaims {
  if (!isValidDid(did)) throw new Error('invalid holder DID')
  return { ...claims, holderDid: did }
}

const FIELDS: (keyof PassportClaims)[] = [
  'givenNames', 'surname', 'birthDate', 'nationality', 'issuingState',
  'documentExpiry', 'tier', 'chipFreshness', 'paResult', 'holderDid'
]

export function claimsEqual(a: PassportClaims, b: PassportClaims): boolean {
  const exact = (o: object): boolean => {
    const keys = Object.keys(o)
    return keys.length === FIELDS.length && FIELDS.every(k => keys.includes(k))
  }
  return exact(a) && exact(b) && FIELDS.every(k => a[k] === b[k])
}
