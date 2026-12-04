import type { VerifiedClaims } from 'identity-core'

/** Fields of an ICAO 9303 TD3 (passport) MRZ. Dates as the MRZ's 6-digit yyMMdd (see `fullDates`). */
export type Td3 = {
  issuingState: string
  /** Raw 39-char name field: SURNAME<<GIVEN<NAMES, `<`-padded, possibly truncated. */
  nameField: string
  nationality: string
  birthDate: string
  expiryDate: string
}

const TD3_RE = /^P[A-Z<][A-Z<]{3}[A-Z<]{39}[A-Z0-9<]{9}[0-9<][A-Z<]{3}[0-9]{6}[0-9][MF<X][0-9]{6}[0-9][A-Z0-9<]{16}$/
const NAME_LEN = 39

/** Parse the 88-char TD3 MRZ (both lines concatenated, as the reader returns it). Null if it is not one. */
export function parseTd3(mrz: string): Td3 | null {
  if (typeof mrz !== 'string' || !TD3_RE.test(mrz)) return null
  const l1 = mrz.slice(0, 44)
  const l2 = mrz.slice(44)
  return {
    issuingState: l1.slice(2, 5).replace(/</g, ''),
    nameField: l1.slice(5, 44),
    nationality: l2.slice(10, 13).replace(/</g, ''),
    birthDate: l2.slice(13, 19),
    expiryDate: l2.slice(21, 27)
  }
}

/** Claim value in MRZ form: uppercase, spaces and hyphens as `<`, trailing fillers removed. */
function toMrz(s: string): string {
  return s.toUpperCase().replace(/[ -]/g, '<').replace(/<+$/, '')
}

const iso = (century: string, yyMMdd: string): string =>
  `${century}${yyMMdd.slice(0, 2)}-${yyMMdd.slice(2, 4)}-${yyMMdd.slice(4, 6)}`

/**
 * Full YYYY-MM-DD dates from the MRZ (ruling R12): birth year is 19yy if yy is above the current
 * two-digit UTC year, else 20yy; expiry year is always 20yy.
 */
export function fullDates(td3: Td3, now: number): { birthDate: string; expiryDate: string } {
  const currentYy = new Date(now).getUTCFullYear() % 100
  const birthYy = Number(td3.birthDate.slice(0, 2))
  return {
    birthDate: iso(birthYy > currentYy ? '19' : '20', td3.birthDate),
    expiryDate: iso('20', td3.expiryDate)
  }
}

function namesMatch(surname: string, givenNames: string, nameField: string): boolean {
  const sur = toMrz(surname)
  const given = toMrz(givenNames)
  // `<<` is the primary-identifier separator; it may not occur inside a claimed name part.
  if (sur === '' || sur.includes('<<') || given.includes('<<')) return false
  const claimed = given === '' ? sur : `${sur}<<${given}`
  if (claimed.padEnd(NAME_LEN, '<') === nameField) return true
  // Truncation: only a full field (39 chars, not ending in a filler) can be a cut-off longer name.
  return claimed.length > NAME_LEN && !nameField.endsWith('<') && claimed.startsWith(nameField)
}

/** True iff every MRZ-derived claim equals the MRZ (ruling R2) and the fixed tier-1 values are present. */
export function claimsMatchMrz(claims: VerifiedClaims, mrz: string, now: number): boolean {
  const td3 = parseTd3(mrz)
  if (!td3) return false
  const dates = fullDates(td3, now)
  return (
    claims.tier === '1' &&
    claims.chipFreshness === 'none' &&
    claims.paResult === 'passive-authentication-passed' &&
    toMrz(claims.issuingState) === td3.issuingState &&
    toMrz(claims.nationality) === td3.nationality &&
    claims.birthDate === dates.birthDate &&
    claims.documentExpiry === dates.expiryDate &&
    namesMatch(claims.surname, claims.givenNames, td3.nameField)
  )
}
