import { describe, expect, it } from 'vitest'
import { certifierClaims, claimsFromRead, type VerifiedClaims } from 'identity-core'
import { claimsMatchMrz, fullDates, parseTd3 } from '../src/pa/mrz'

// ICAO 9303 Part 4 specimen (Utopia) — not a real person.
const L1 = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<'
const L2 = 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'
const MRZ = L1 + L2
const NOW = Date.UTC(2026, 10, 30) // current two-digit year: 26
const withDates = (birth: string, expiry: string) => L1 + L2.slice(0, 13) + birth + L2[19] + L2[20] + expiry + L2.slice(27)

const CLAIMS: VerifiedClaims = {
  givenNames: 'Anna Maria',
  surname: 'Eriksson',
  birthDate: '1974-08-12',
  nationality: 'UTO',
  issuingState: 'UTO',
  documentExpiry: '2012-04-15',
  tier: '1',
  chipFreshness: 'none',
  paResult: 'passive-authentication-passed'
}

describe('parseTd3', () => {
  it('extracts the TD3 fields', () => {
    expect(parseTd3(MRZ)).toEqual({
      issuingState: 'UTO',
      nameField: 'ERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<',
      nationality: 'UTO',
      birthDate: '740812',
      expiryDate: '120415'
    })
  })

  it('strips fillers from 1- and 2-letter state codes', () => {
    const m = 'P<D<<' + L1.slice(5) + L2.slice(0, 10) + 'D<<' + L2.slice(13)
    expect(parseTd3(m)).toMatchObject({ issuingState: 'D', nationality: 'D' })
  })

  it('rejects anything that is not an 88-char TD3 MRZ', () => {
    expect(parseTd3(MRZ.slice(1))).toBeNull()
    expect(parseTd3(MRZ.toLowerCase())).toBeNull()
    expect(parseTd3('I' + MRZ.slice(1))).toBeNull()
  })
})

describe('claimsMatchMrz', () => {
  it('accepts claims derived from the MRZ (case-insensitive, spaces as fillers)', () => {
    expect(claimsMatchMrz(CLAIMS, MRZ, NOW)).toBe(true)
    expect(claimsMatchMrz({ ...CLAIMS, surname: 'ERIKSSON', givenNames: 'anna maria' }, MRZ, NOW)).toBe(true)
  })

  it('treats hyphens as fillers', () => {
    expect(claimsMatchMrz({ ...CLAIMS, givenNames: 'Anna-Maria' }, MRZ, NOW)).toBe(true)
  })

  for (const [field, value] of [
    ['surname', 'Eriksen'],
    ['givenNames', 'Anna'],
    ['givenNames', 'Anna Marie'],
    ['birthDate', '1974-08-13'],
    ['documentExpiry', '2012-04-16'],
    ['nationality', 'XXX'],
    ['issuingState', 'XXX'],
    ['birthDate', '19740812'],
    ['tier', '2'],
    ['chipFreshness', 'fresh'],
    ['paResult', 'skipped']
  ] as const) {
    it(`rejects a changed ${field} (${value})`, () => {
      expect(claimsMatchMrz({ ...CLAIMS, [field]: value } as VerifiedClaims, MRZ, NOW)).toBe(false)
    })
  }

  it('does not let the surname/given-name boundary move', () => {
    expect(claimsMatchMrz({ ...CLAIMS, surname: 'Eriksson  Anna', givenNames: 'Maria' }, MRZ, NOW)).toBe(false)
    expect(claimsMatchMrz({ ...CLAIMS, surname: 'Eriksson', givenNames: '' }, MRZ, NOW)).toBe(false)
  })

  it('accepts a surname-only MRZ with empty given names', () => {
    const m = 'P<UTOERIKSSON' + '<'.repeat(31) + L2
    expect(claimsMatchMrz({ ...CLAIMS, givenNames: '' }, m, NOW)).toBe(true)
    expect(claimsMatchMrz(CLAIMS, m, NOW)).toBe(false)
  })

  describe('truncated names (39-char name field)', () => {
    const surname = 'Vandenberghe Oppenheimer'
    const given = 'Maximiliana Theodora'
    // VANDENBERGHE<OPPENHEIMER<<MAXIMILIANA<THEODORA = 46 chars, cut at 39
    const field = 'VANDENBERGHE<OPPENHEIMER<<MAXIMILIANA<THEODORA'.slice(0, 39)
    const m = 'P<UTO' + field + L2

    it('accepts a full claim whose MRZ form starts with the full name field', () => {
      expect(field).toHaveLength(39)
      expect(claimsMatchMrz({ ...CLAIMS, surname, givenNames: given }, m, NOW)).toBe(true)
    })

    it('rejects a claim that differs within the truncated prefix', () => {
      expect(claimsMatchMrz({ ...CLAIMS, surname, givenNames: 'Maximiliano Theodora' }, m, NOW)).toBe(false)
    })

    it('does not apply prefix matching when the name field is not full', () => {
      // field not full: claim with extra trailing given name must not match
      expect(claimsMatchMrz({ ...CLAIMS, givenNames: 'Anna Maria Louise' }, MRZ, NOW)).toBe(false)
    })

    it('rejects an extra given name against a 37-char surname-only field (SURNAME37<<)', () => {
      const sur = 'A'.repeat(37)
      const m37 = 'P<UTO' + sur + '<<' + L2
      expect(claimsMatchMrz({ ...CLAIMS, surname: sur, givenNames: '' }, m37, NOW)).toBe(true)
      expect(claimsMatchMrz({ ...CLAIMS, surname: sur, givenNames: 'X' }, m37, NOW)).toBe(false)
    })

    it('rejects an extra word against a 38-char name form', () => {
      const sur = 'B'.repeat(30)
      const m38 = 'P<UTO' + sur + '<<CDEFGH<' + L2
      expect(claimsMatchMrz({ ...CLAIMS, surname: sur, givenNames: 'Cdefgh' }, m38, NOW)).toBe(true)
      expect(claimsMatchMrz({ ...CLAIMS, surname: sur, givenNames: 'Cdefgh X' }, m38, NOW)).toBe(false)
    })
  })
})

describe('century (R12)', () => {
  it('birth year: 19yy above the current two-digit year, else 20yy', () => {
    const m = withDates('080501', '340415')
    const c = { ...CLAIMS, documentExpiry: '2034-04-15' }
    expect(claimsMatchMrz({ ...c, birthDate: '1908-05-01' }, m, NOW)).toBe(false)
    expect(claimsMatchMrz({ ...c, birthDate: '2008-05-01' }, m, NOW)).toBe(true)
    const b = withDates('270101', '340415')
    expect(claimsMatchMrz({ ...c, birthDate: '1927-01-01' }, b, NOW)).toBe(true)
    expect(claimsMatchMrz({ ...c, birthDate: '2027-01-01' }, b, NOW)).toBe(false)
    const e = withDates('260101', '340415')
    expect(claimsMatchMrz({ ...c, birthDate: '2026-01-01' }, e, NOW)).toBe(true)
  })

  it('expiry year is always 20yy', () => {
    const m = withDates('740812', '990415')
    const c = { ...CLAIMS, birthDate: '1974-08-12' }
    expect(claimsMatchMrz({ ...c, documentExpiry: '2099-04-15' }, m, NOW)).toBe(true)
    expect(claimsMatchMrz({ ...c, documentExpiry: '1999-04-15' }, m, NOW)).toBe(false)
    expect(claimsMatchMrz({ ...CLAIMS, documentExpiry: '1912-04-15' }, MRZ, NOW)).toBe(false)
  })

  it('fullDates expands the MRZ dates', () => {
    expect(fullDates(parseTd3(MRZ)!, NOW)).toEqual({ birthDate: '1974-08-12', expiryDate: '2012-04-15' })
  })
})

describe('identity-core certifierClaims (the app client) against claimsMatchMrz', () => {
  // Reader names may come from DG11: mixed case, diacritics, punctuation.
  const read = (mrz: string) => ({
    firstName: 'Anna María',
    lastName: "Eriksson-O'Neil",
    birthDate: '1974-08-12',
    expiryDate: '2012-04-15',
    nationality: 'UTO',
    mrz,
    verification: {}
  })

  it('reader names as-is would be rejected; MRZ-derived claims are accepted', () => {
    const r = read(MRZ)
    expect(claimsMatchMrz(claimsFromRead(r), MRZ, NOW)).toBe(false)
    expect(claimsMatchMrz(certifierClaims(r), MRZ, NOW)).toBe(true)
  })

  it('accepts truncated, surname-only and two-line (jmrtd) MRZs', () => {
    const truncated = 'P<UTO' + 'VANDENBERGHE<OPPENHEIMER<<MAXIMILIANA<THEODORA'.slice(0, 39) + L2
    const surnameOnly = 'P<UTOERIKSSON' + '<'.repeat(31) + L2
    for (const m of [truncated, surnameOnly]) {
      expect(claimsMatchMrz(certifierClaims(read(m)), m, NOW)).toBe(true)
    }
    expect(claimsMatchMrz(certifierClaims(read(`${L1}\n${L2}\n`)), MRZ, NOW)).toBe(true)
  })

  it('accepts 1-letter state codes with fillers trimmed on the claim side', () => {
    const m = 'P<D<<' + L1.slice(5) + L2.slice(0, 10) + 'D<<' + L2.slice(13)
    const c = certifierClaims({ ...read(m), nationality: 'D<<' })
    expect(c).toMatchObject({ nationality: 'D', issuingState: 'D' })
    expect(claimsMatchMrz(c, m, NOW)).toBe(true)
  })
})
