import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { establishIssuer, loadCscas, spkiDer, subjectCountry } from './chain'
import { expectedDsCountry } from './country'
import { buildDg1 } from './dg1'
import { DIGESTS, digest, verifySignature } from './sig'
import { OID_LDS_SECURITY_OBJECT, parseSod, type ParsedSod } from './sod'

export { loadCscas }

export type PaVerdict =
  | { ok: true; hashAlgorithm: string }
  | {
      ok: false
      reason: 'sod-unparseable' | 'signature-invalid' | 'algorithm-unsupported' | 'issuer-not-established' | 'dg1-mismatch'
    }

type FailReason = Extract<PaVerdict, { ok: false }>['reason']
const fail = (reason: FailReason): PaVerdict => ({ ok: false, reason })

const OID_CONTENT_TYPE = '1.2.840.113549.1.9.3'
const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4'
const OID_SUBJECT_KEY_IDENTIFIER = '2.5.29.14'

/**
 * ICAO 9303 Passive Authentication re-verification:
 * 1. parse EF.SOD (CMS SignedData over an LDSSecurityObject),
 * 2. check messageDigest over eContent and verify the signer signature with the embedded DS cert,
 * 3. chain the DS cert to a trusted CSCA (as of DS notBefore) and match its country to the MRZ,
 * 4. compare hash(DG1 rebuilt from the MRZ) with the SOD's DG1 entry.
 * Signatures are verified with node:crypto (OpenSSL) so brainpool / explicit-parameter EC keys work.
 *
 * Never throws for bad evidence. Throws only if `cscaPems` (operator config) is unparseable.
 * Never logs: the MRZ and SOD are PII.
 */
export async function verifyPassiveAuth(
  input: { sodB64: string; mrz: string },
  cscaPems: string[]
): Promise<PaVerdict> {
  return verifyPassiveAuthWithCscas(input, loadCscas(cscaPems))
}

/** As `verifyPassiveAuth`, with CSCAs already parsed by `loadCscas` (once, at startup). */
export async function verifyPassiveAuthWithCscas(
  input: { sodB64: string; mrz: string },
  cscas: pkijs.Certificate[]
): Promise<PaVerdict> {
  let sod: ParsedSod
  try {
    sod = parseSod(fromB64(input.sodB64))
  } catch {
    return fail('sod-unparseable')
  }

  let dsCert: pkijs.Certificate
  try {
    const signerInfo = sod.signedData.signerInfos[0]!
    const found = findSignerCert(sod.signedData, signerInfo)
    if (!found) return fail('signature-invalid')
    dsCert = found
    const r = verifySignerInfo(signerInfo, sod.eContent, dsCert)
    if (r !== 'ok') return fail(r)
  } catch {
    return fail('signature-invalid')
  }

  try {
    if (cscas.length === 0) return fail('issuer-not-established')
    const chain = establishIssuer(dsCert, cscas)
    if (chain === 'unsupported') return fail('algorithm-unsupported')
    if (chain !== 'established') return fail('issuer-not-established')

    // Issuing state unmapped → check skipped (only the CSCA chain binds the DS to a state then).
    const expected = expectedDsCountry(input.mrz)
    if (expected !== undefined && subjectCountry(dsCert) !== expected) return fail('issuer-not-established')
  } catch {
    return fail('issuer-not-established')
  }

  try {
    const expected = sod.lds.dataGroupHashes.get(1)
    if (!expected) return fail('dg1-mismatch')
    if (!bytesEqual(digest(sod.lds.hashAlgorithm.node, buildDg1(input.mrz)), expected)) return fail('dg1-mismatch')
  } catch {
    return fail('dg1-mismatch')
  }

  return { ok: true, hashAlgorithm: sod.lds.hashAlgorithm.name }
}

/**
 * CMS signer check: contentType attr = LDSSecurityObject, messageDigest attr = digest(eContent),
 * and the signature over the signedAttrs DER re-tagged as SET (or over eContent if there are none).
 */
function verifySignerInfo(
  signerInfo: pkijs.SignerInfo,
  eContent: Uint8Array,
  dsCert: pkijs.Certificate
): 'ok' | 'signature-invalid' | 'algorithm-unsupported' {
  const digestOid = signerInfo.digestAlgorithm.algorithmId
  const hash = DIGESTS[digestOid]
  if (!hash) return 'algorithm-unsupported'

  let signedBytes = eContent
  if (signerInfo.signedAttrs) {
    const attrs = signerInfo.signedAttrs.attributes
    const contentType = singleValue(attrs, OID_CONTENT_TYPE)
    const md = singleValue(attrs, OID_MESSAGE_DIGEST)
    if (!(contentType instanceof asn1js.ObjectIdentifier) || contentType.getValue() !== OID_LDS_SECURITY_OBJECT) {
      return 'signature-invalid'
    }
    if (!(md instanceof asn1js.OctetString) || !bytesEqual(new Uint8Array(md.getValue()), digest(hash.node, eContent))) {
      return 'signature-invalid'
    }
    // Original signedAttrs bytes with the [0] IMPLICIT tag replaced by SET (0x31).
    signedBytes = new Uint8Array(signerInfo.signedAttrs.encodedValue)
    signedBytes[0] = 0x31
  }

  const r = verifySignature(
    signerInfo.signatureAlgorithm,
    digestOid,
    spkiDer(dsCert),
    signedBytes,
    signerInfo.signature.valueBlock.valueHexView
  )
  if (r === 'valid') return 'ok'
  return r === 'unsupported' ? 'algorithm-unsupported' : 'signature-invalid'
}

function singleValue(attrs: pkijs.Attribute[], type: string): unknown {
  const matching = attrs.filter((a) => a.type === type)
  if (matching.length !== 1 || matching[0]!.values.length !== 1) return undefined
  return matching[0]!.values[0]
}

/** Signer cert by issuerAndSerialNumber, or by subjectKeyIdentifier (SKI extension, else SHA-1 of the key). */
function findSignerCert(signedData: pkijs.SignedData, signerInfo: pkijs.SignerInfo): pkijs.Certificate | undefined {
  const certs = (signedData.certificates ?? []).filter((c): c is pkijs.Certificate => c instanceof pkijs.Certificate)
  const sid = signerInfo.sid
  if (sid instanceof pkijs.IssuerAndSerialNumber) {
    return certs.find((c) => c.issuer.isEqual(sid.issuer) && c.serialNumber.isEqual(sid.serialNumber))
  }
  // [0] SubjectKeyIdentifier (IMPLICIT OCTET STRING; pkijs may surface it primitive or constructed)
  const node = sid as asn1js.Constructed & asn1js.Primitive
  const keyId = node.idBlock.isConstructed
    ? new Uint8Array((node.valueBlock.value[0] as asn1js.OctetString).valueBlock.valueHexView)
    : new Uint8Array(node.valueBlock.valueHexView)
  return certs.find((c) => {
    const ext = c.extensions?.find((e) => e.extnID === OID_SUBJECT_KEY_IDENTIFIER)
    const ski =
      ext?.parsedValue instanceof asn1js.OctetString
        ? new Uint8Array(ext.parsedValue.getValue())
        : digest('sha1', c.subjectPublicKeyInfo.subjectPublicKey.valueBlock.valueHexView)
    return bytesEqual(ski, keyId)
  })
}

function fromB64(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '')
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)) throw new Error('bad base64')
  return new Uint8Array(Buffer.from(clean, 'base64'))
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}
