import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { describe, expect, it } from 'vitest'
import { buildDg1 } from '../src/pa/dg1'
import { loadCscas, verifyPassiveAuth } from '../src/pa/verify'
import { makeSod, type FixtureAlg } from './fixtures/makeSod'

// ICAO 9303 Part 4 specimen (Utopia) — not a real person.
const MRZ =
  'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<' + 'L898902C36UTO7408122F1204159ZE184226B<<<<<10'

const YEAR = 365 * 86_400_000
const at = (offsetMs: number) => new Date(Date.now() + offsetMs)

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

  for (const sid of ['skiExtension', 'keyHash'] as const) {
    it(`resolves the signer cert by subjectKeyIdentifier (${sid})`, async () => {
      const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, sid })
      expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toMatchObject({ ok: true })
    })
  }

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

  it('rejects eContent substituted after signing (messageDigest mismatch)', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, tamperEContent: true })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({ ok: false, reason: 'signature-invalid' })
  })

  it('reports an unknown signature algorithm as algorithm-unsupported', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, unknownSigAlg: true })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({
      ok: false,
      reason: 'algorithm-unsupported'
    })
  })

  it('accepts a brainpoolP256r1 SOD whose keys carry explicit EC domain parameters', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, alg: 'ecdsa-brainpoolP256r1-explicit-sha256' })
    // The fixture really uses explicit parameters (a SEQUENCE), not a named-curve OID.
    const csca = pkijs.Certificate.fromBER(fromB64(cscaPem.replace(/-----[A-Z ]+-----|\s/g, '')))
    expect(csca.subjectPublicKeyInfo.algorithm.algorithmParams).toBeInstanceOf(asn1js.Sequence)
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({ ok: true, hashAlgorithm: 'SHA-256' })
  })

  it('accepts an expired DS cert (chain validated as of DS notBefore)', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, dsValidity: [at(-3 * YEAR), at(-YEAR)] })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toMatchObject({ ok: true })
  })

  it('accepts an expired CSCA cert when the DS was issued inside its validity', async () => {
    const { sodB64, cscaPem } = await makeSod({
      mrz: MRZ,
      cscaValidity: [at(-10 * YEAR), at(-YEAR)],
      dsValidity: [at(-5 * YEAR), at(-2 * YEAR)]
    })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toMatchObject({ ok: true })
  })

  it('rejects a DS issued after the CSCA expired', async () => {
    const { sodB64, cscaPem } = await makeSod({
      mrz: MRZ,
      cscaValidity: [at(-10 * YEAR), at(-2 * YEAR)],
      dsValidity: [at(-YEAR), at(YEAR)]
    })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({
      ok: false,
      reason: 'issuer-not-established'
    })
  })

  it('rejects a DS cert whose country does not match the MRZ issuing state', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, dsCountry: 'DE' })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({
      ok: false,
      reason: 'issuer-not-established'
    })
  })

  it("rejects a DS whose C= differs from its issuing CSCA's C= (UT CSCA vouching for a DE DS)", async () => {
    const mrzDe = MRZ.slice(0, 2) + 'D<<' + MRZ.slice(5)
    const { sodB64, cscaPem } = await makeSod({ mrz: mrzDe, dsCountry: 'DE' })
    expect(await verifyPassiveAuth({ sodB64, mrz: mrzDe }, [cscaPem])).toEqual({
      ok: false,
      reason: 'issuer-not-established'
    })
  })

  it('rejects a DS cert whose outer signatureAlgorithm differs from the TBS signature field', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ, dsOuterSigAlgMismatch: true })
    expect(await verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem])).toEqual({
      ok: false,
      reason: 'issuer-not-established'
    })
  })

  it('tolerates 0x00/0xFF padding after the SOD TLV, but not other trailing bytes', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ })
    const raw = fromB64(sodB64)
    const pad = (tail: number[]) => btoa(String.fromCharCode(...raw, ...tail))
    expect(await verifyPassiveAuth({ sodB64: pad([0, 0, 0xff, 0xff]), mrz: MRZ }, [cscaPem])).toMatchObject({ ok: true })
    expect(await verifyPassiveAuth({ sodB64: pad([0x01]), mrz: MRZ }, [cscaPem])).toEqual({
      ok: false,
      reason: 'sod-unparseable'
    })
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

describe('loadCscas', () => {
  it('parses valid PEMs and throws on unparseable CSCA config', async () => {
    const { sodB64, cscaPem } = await makeSod({ mrz: MRZ })
    expect(loadCscas([cscaPem])).toHaveLength(1)
    // Overwrite the leading SEQUENCE header of the DER body.
    const corrupt = cscaPem.replace(/(-----BEGIN CERTIFICATE-----\n)..../, '$1AAAA')
    expect(() => loadCscas([corrupt])).toThrow()
    expect(() => loadCscas(['not a pem'])).toThrow()
    await expect(verifyPassiveAuth({ sodB64, mrz: MRZ }, [cscaPem, corrupt])).rejects.toThrow()
  })
})

/** Strip the EF.SOD application tag 0x77 (BER length) to get the bare ContentInfo. */
function unwrapEfSod(b64: string): string {
  const b = fromB64(b64)
  if (b[0] !== 0x77) throw new Error('fixture SOD is not 0x77-wrapped')
  const l = b[1]!
  const off = l < 0x80 ? 2 : 2 + (l & 0x7f)
  return btoa(String.fromCharCode(...b.subarray(off)))
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
}
