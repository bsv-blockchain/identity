/**
 * Generate the test passports behind the app's dev-only "Use test passport" button.
 *
 *   pnpm --filter certifier make:test-passports
 *
 * Each passport is ICAO specimen data for the fictional state Utopia (UTO), with an EF.SOD
 * signed by a synthetic Document Signer under a synthetic CSCA (C=UT), via the test fixture
 * makeSod. The signing keys exist only in this process and are discarded; only public output
 * is written:
 *   test-passports/csca.pem                  trust these by pointing CSCA_PEM_PATH here (CHAIN=test only;
 *                                            server.ts refuses a C=UT CSCA with CHAIN=main)
 *   ../../apps/mobile/src/dev/testPassports.json   reads the app hands to the flow
 *
 * The certifier sponsors each SOD once per process, so each passport gives one funded run
 * until the certifier restarts. Re-running this script makes new passports and a new CSCA.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeSod } from '../test/fixtures/makeSod'

const here = dirname(fileURLToPath(import.meta.url))
const CSCA_OUT = join(here, '../test-passports/csca.pem')
const APP_OUT = join(here, '../../../apps/mobile/src/dev/testPassports.json')

const EXPIRY = '340415'

type Person = { surname: string; given: string[]; documentNo: string; birth: string; gender: 'M' | 'F' }

const PEOPLE: Person[] = [
  { surname: 'ERIKSSON', given: ['ANNA', 'MARIA'], documentNo: 'L898902C3', birth: '740812', gender: 'F' },
  { surname: 'TESTER', given: ['JAN'], documentNo: 'T00000011', birth: '900101', gender: 'M' },
  { surname: 'MUSTER', given: ['ERIKA'], documentNo: 'T00000022', birth: '850615', gender: 'F' }
]

/** ICAO 9303 check digit: weights 7,3,1; '<' = 0, A-Z = 10..35. */
function checkDigit(s: string): string {
  const w = [7, 3, 1]
  let sum = 0
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    const v = c === '<' ? 0 : c >= '0' && c <= '9' ? Number(c) : c.charCodeAt(0) - 55
    sum += v * w[i % 3]!
  }
  return String(sum % 10)
}

function td3(p: Person): string {
  const line1 = `P<UTO${p.surname}<<${p.given.join('<')}`.padEnd(44, '<')
  const doc = p.documentNo + checkDigit(p.documentNo)
  const dob = p.birth + checkDigit(p.birth)
  const exp = EXPIRY + checkDigit(EXPIRY)
  const opt = '<'.repeat(14)
  const optCd = opt + checkDigit(opt)
  const line2 = `${doc}UTO${dob}${p.gender}${exp}${optCd}${checkDigit(doc + dob + exp + optCd)}`
  if (line1.length !== 44 || line2.length !== 44) throw new Error(`bad TD3 for ${p.surname}`)
  return line1 + line2
}

/** YYMMDD as YYYY-MM-DD; the specimens' births are 19xx, expiry 20xx. */
const iso = (yymmdd: string, century: string) => `${century}${yymmdd.slice(0, 2)}-${yymmdd.slice(2, 4)}-${yymmdd.slice(4, 6)}`

const cscas: string[] = []
const passports = []
for (const p of PEOPLE) {
  const mrz = td3(p)
  const { sodB64, cscaPem } = await makeSod({ mrz })
  cscas.push(cscaPem.trim())
  passports.push({
    label: `${p.given[0]![0]}${p.given[0]!.slice(1).toLowerCase()} ${p.surname[0]}${p.surname.slice(1).toLowerCase()} (Utopia)`,
    firstName: p.given.join(' '),
    lastName: p.surname,
    gender: p.gender,
    nationality: 'UTO',
    documentNo: p.documentNo,
    birthDate: iso(p.birth, '19'),
    expiryDate: iso(EXPIRY, '20'),
    mrz,
    sod: sodB64
  })
}

mkdirSync(dirname(CSCA_OUT), { recursive: true })
writeFileSync(CSCA_OUT, cscas.join('\n') + '\n')
mkdirSync(dirname(APP_OUT), { recursive: true })
writeFileSync(APP_OUT, JSON.stringify(passports, null, 2) + '\n')
console.log(`wrote ${passports.length} test passports:\n  ${CSCA_OUT}\n  ${APP_OUT}`)
