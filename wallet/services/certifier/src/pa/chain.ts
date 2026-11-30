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

export type IssuerResult = 'established' | 'not-established' | 'unsupported'

/**
 * Chain model (ICAO PKI): the DS cert must carry a valid signature by a CSCA whose subject matches
 * the DS issuer, and the DS must have been issued (notBefore) within that CSCA's validity period.
 * Validity is judged as of DS notBefore, not today: an expired DS or CSCA does not invalidate
 * a passport that is otherwise still valid.
 */
export function establishIssuer(ds: pkijs.Certificate, cscas: pkijs.Certificate[]): IssuerResult {
  const issuedAt = ds.notBefore.value.getTime()
  let unsupported = false
  for (const csca of cscas) {
    if (!csca.subject.isEqual(ds.issuer)) continue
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
