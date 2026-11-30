import { describe, expect, it } from 'vitest'
import { buildDg1 } from '../src/pa/dg1'
import { verifyPassiveAuth } from '../src/pa/verify'
import { makeSod, type FixtureAlg } from './fixtures/makeSod'

// ICAO 9303 Part 4 specimen (Utopia) — not a real person.
const MRZ =
  'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<' + 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join(' ')

describe('buildDg1', () => {
  it('wraps an 88-char TD3 MRZ as 61 5b 5f 1f 58 <mrz>', () => {
    expect(MRZ).toHaveLength(88)
    const dg1 = buildDg1(MRZ)
    expect(hex(dg1.slice(0, 5))).toBe('61 5b 5f 1f 58')
    expect(dg1).toHaveLength(5 + 88)
    expect(new TextDecoder().decode(dg1.slice(5))).toBe(MRZ)
  })
})

describe('verifyPassiveAuth', () => {
  it('accepts a valid synthetic SOD', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({
      ok: true,
      hashAlgorithm: 'SHA-256'
    })
  })

  it('accepts a SOD without the EF.SOD 0x77 application wrapper', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ })
    const unwrapped = unwrapEfSod(sodB64)
    expect(fromB64(unwrapped)[0]).toBe(0x30)
    expect(await verifyPassiveAuth({ sodB64: unwrapped, mrz: MRZ }, [cscaPem])).toMatchObject({ ok: true })
  })

  it('rejects tampered DG1', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, tamperDg1: true })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({ ok: false, reason: 'dg1-mismatch' })
  })

  it('rejects an MRZ that differs from the one the SOD was issued for', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ })
    const other = MRZ.replace('ERIKSSON', 'ERIKSSEN')
    expect(await verifyPassiveAuth({ sodB64, mrz: other }, [cscaPem])).toEqual({ ok: false, reason: 'dg1-mismatch' })
  })

  it('rejects DS cert not chaining to CSCA', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, foreignCsca: true })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({
      ok: false,
      reason: 'issuer-not-established'
    })
  })

  it('rejects when the CSCA list is empty', async () => {
    const { sodB64 } = await makeSod({ mrz: MRZ })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [])).toEqual({ ok: false, reason: 'issuer-not-established' })
  })

  it('rejects a bad signer signature', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, badSignature: true })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({ ok: false, reason: 'signature-invalid' })
  })

  it('rejects garbage', async () => {
    const { cscaPem } = await makeSod({ mrz: MRZ })
    for (const sodB64 of ['', 'not base64 !!', btoa('hello world'), 'MAMCAQA=']) {
      expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({ ok: false, reason: 'sod-unparseable' })
    }
  })

  const algs: { alg: FixtureAlg; hashAlgorithm: string }[] = [
    { alg: 'ecdsa-p384-sha384', hashAlgorithm: 'SHA-384' },
    { alg: 'rsa-pkcs1-sha256', hashAlgorithm: 'SHA-256' },
    { alg: 'rsa-pss-sha256', hashAlgorithm: 'SHA-256' },
    { alg: 'rsa-pkcs1-sha512', hashAlgorithm: 'SHA-512' }
  ]
  for (const { alg, hashAlgorithm } of algs) {
    it(`accepts a valid SOD signed with ${alg}`, async () => {
      const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, alg })
      expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({ ok: true, hashAlgorithm })
    })
  }
})

/** Strip the EF.SOD application tag 0x77 (BER length) to get the bare ContentInfo. */
function unwrapEfSod(b64: string): string {
  const b = fromB64(b64)
  if (b[0] !== 0x77) throw new Error('fixture SOD is not 0x77-wrapped')
  const l = b[1]!
  const off = l < 0x80 ? 2 : 2 + (l & 0x7f)
  return btoa(String.fromCharCode(...b.subarray(off)))
}

function fromB64(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
