import { readFileSync } from 'node:fs'
import { certifierClaims } from 'identity-core'
import { describe, expect, it } from 'vitest'
import passports from '../../../apps/mobile/src/dev/testPassports.json'
import { assertCscasForChain, loadCscas, TEST_CSCA_COUNTRY, subjectCountry } from '../src/pa/chain'
import { claimsMatchMrz } from '../src/pa/mrz'
import { verifyPassiveAuthWithCscas } from '../src/pa/verify'

// The committed output of scripts/make-test-passports.ts, checked as the certifier will see it.
const cscas = loadCscas([readFileSync(new URL('../test-passports/csca.pem', import.meta.url), 'utf8')])

describe('committed test passports', () => {
  it('are signed under test CSCAs only, which main refuses', () => {
    expect(cscas.map(subjectCountry)).toEqual(passports.map(() => TEST_CSCA_COUNTRY))
    expect(() => assertCscasForChain('main', cscas)).toThrow()
  })

  it.each(passports.map((p) => [p.label, p] as const))('%s passes Passive Authentication and the MRZ claim check', async (_l, p) => {
    expect(await verifyPassiveAuthWithCscas({ sodB64: p.sod, mrz: p.mrz }, cscas)).toMatchObject({ ok: true })
    const read = { ...p, verification: { securityObject: { sod: p.sod } } }
    expect(claimsMatchMrz(certifierClaims(read), p.mrz, Date.now())).toBe(true)
  })

  it('fail without their CSCA', async () => {
    const p = passports[0]!
    expect(await verifyPassiveAuthWithCscas({ sodB64: p.sod, mrz: p.mrz }, [])).toMatchObject({ ok: false })
  })
})
