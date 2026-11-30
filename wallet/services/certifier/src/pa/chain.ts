import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { verifySignature } from './sig'

/**
 * Parse CSCA trust anchors. This is operator configuration, not evidence: any PEM string without a
 * CERTIFICATE block, or any block that does not parse, throws so misconfiguration is loud.
 */
export function loadCscas(pems: string[]): pkijs.Certificate[] {
  return pems.flatMap((pem, i) => {
    const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g)
    if (!blocks) throw new Error(`CSCA PEM #${i}: no CERTIFICATE block`)
    return blocks.map((block, j) => {
      try {
        const b64 = block.replace(/-----(BEGIN|END) CERTIFICATE-----|\s+/g, '')
        return pkijs.Certificate.fromBER(Buffer.from(b64, 'base64'))
      } catch {
        throw new Error(`CSCA PEM #${i} block #${j}: unparseable certificate`)
      }
    })
  })
}

const OID_COUNTRY = '2.5.4.6'

export type IssuerResult = 'established' | 'not-established' | 'unsupported'

/**
 * Chain model (ICAO PKI): the DS cert must carry a valid signature by a CSCA whose subject matches
 * the DS issuer, and the DS must have been issued (notBefore) within that CSCA's validity period.
 * Validity is judged as of DS notBefore, not today: an expired DS or CSCA does not invalidate
 * a passport that is otherwise still valid.
 * ICAO 9303-12: the DS subject C= must equal the issuing CSCA's C=, so in a multi-state trust list
 * one state's CSCA cannot vouch for another state's DS.
 * RFC 5280: the outer signatureAlgorithm must equal the TBS-inner signature AlgorithmIdentifier.
 */
export function establishIssuer(ds: pkijs.Certificate, cscas: pkijs.Certificate[]): IssuerResult {
  if (!bytesEqual(algDer(ds.signatureAlgorithm), algDer(ds.signature))) return 'not-established'
  const issuedAt = ds.notBefore.value.getTime()
  const dsCountry = subjectCountry(ds)
  let unsupported = false
  for (const csca of cscas) {
    if (!csca.subject.isEqual(ds.issuer)) continue
    if (dsCountry === undefined || subjectCountry(csca) !== dsCountry) continue
    if (issuedAt < csca.notBefore.value.getTime() || issuedAt > csca.notAfter.value.getTime()) continue
    const r = verifySignature(
      ds.signatureAlgorithm,
      undefined,
      spkiDer(csca),
      ds.tbsView,
      ds.signatureValue.valueBlock.valueHexView
    )
    if (r === 'valid') return 'established'
    if (r === 'unsupported') unsupported = true
  }
  return unsupported ? 'unsupported' : 'not-established'
}

/** Upper-cased C= of the certificate subject, if present. */
export function subjectCountry(cert: pkijs.Certificate): string | undefined {
  const c = cert.subject.typesAndValues.find((tv) => tv.type === OID_COUNTRY)
  return c?.value.valueBlock.value?.toString().toUpperCase()
}

function algDer(alg: pkijs.AlgorithmIdentifier): Uint8Array {
  return new Uint8Array(alg.toSchema().toBER(false))
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

/** The certificate's SubjectPublicKeyInfo exactly as encoded in its TBS (no re-encoding). */
export function spkiDer(cert: pkijs.Certificate): Uint8Array {
  const tbs = asn1js.fromBER(cert.tbsView).result
  if (!(tbs instanceof asn1js.Sequence)) throw new Error('bad TBSCertificate')
  const fields = tbs.valueBlock.value
  // TBSCertificate: [0] version?, serial, signature, issuer, validity, subject, subjectPublicKeyInfo, ...
  const hasVersion = fields[0]?.idBlock.tagClass === 3 && fields[0]?.idBlock.tagNumber === 0
  const spki = fields[hasVersion ? 6 : 5]
  if (!spki) throw new Error('missing subjectPublicKeyInfo')
  return new Uint8Array(spki.valueBeforeDecodeView)
}

/** Country of the synthetic CSCA behind the test passports (ICAO specimen state Utopia). */
export const TEST_CSCA_COUNTRY = 'UT'

/** A test CSCA anywhere in the trust list is a config mistake on main: refuse to start. */
export function assertCscasForChain(chain: 'test' | 'main', cscas: pkijs.Certificate[]): void {
  if (chain === 'main' && cscas.some((c) => subjectCountry(c) === TEST_CSCA_COUNTRY)) {
    throw new Error(`CSCA_PEM_PATH holds a test CSCA (C=${TEST_CSCA_COUNTRY}); not allowed with CHAIN=main`)
  }
}
