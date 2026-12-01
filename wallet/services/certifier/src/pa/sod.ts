import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { DIGESTS } from './sig'

/** id-signedData */
export const OID_SIGNED_DATA = '1.2.840.113549.1.7.2'
/** id-icao-mrtd-security-ldsSecurityObject */
export const OID_LDS_SECURITY_OBJECT = '2.23.136.1.1.1'

export interface LdsSecurityObject {
  hashAlgorithm: { name: string; node: string }
  dataGroupHashes: Map<number, Uint8Array>
}

export interface ParsedSod {
  signedData: pkijs.SignedData
  /** Encapsulated content bytes (the DER LDSSecurityObject), as covered by messageDigest. */
  eContent: Uint8Array
  lds: LdsSecurityObject
}

/**
 * Parse EF.SOD: optional application tag 0x77 wrapper around a CMS ContentInfo
 * holding SignedData whose encapsulated content is an LDSSecurityObject.
 * Trailing 0x00/0xFF padding after the outer TLV (as read from the chip file) is tolerated.
 * Throws on any structural problem.
 */
export function parseSod(der: Uint8Array): ParsedSod {
  let node = decodeWithPadding(der)
  // EF.SOD application tag: [APPLICATION 23] constructed = 0x77.
  if (node.idBlock.tagClass === 2 && node.idBlock.tagNumber === 23) {
    const inner = (node.valueBlock as { value?: asn1js.AsnType[] }).value
    if (!inner || inner.length !== 1 || !inner[0]) throw new Error('bad EF.SOD wrapper')
    node = inner[0]
  }

  const contentInfo = new pkijs.ContentInfo({ schema: node })
  if (contentInfo.contentType !== OID_SIGNED_DATA) throw new Error('not SignedData')
  const signedData = new pkijs.SignedData({ schema: contentInfo.content })

  const encap = signedData.encapContentInfo
  if (encap.eContentType !== OID_LDS_SECURITY_OBJECT || !encap.eContent) throw new Error('not an LDSSecurityObject')
  if (signedData.signerInfos.length !== 1) throw new Error('expected exactly one signer')

  const eContent = octetStringBytes(encap.eContent)
  return { signedData, eContent, lds: parseLds(eContent) }
}

function parseLds(der: Uint8Array): LdsSecurityObject {
  const seq = asSequence(decodeExact(der))
  const [version, hashAlg, dgHashes] = seq
  if (!(version instanceof asn1js.Integer) || !hashAlg || !dgHashes) throw new Error('bad LDSSecurityObject')

  const hashOid = new pkijs.AlgorithmIdentifier({ schema: hashAlg }).algorithmId
  const hashAlgorithm = DIGESTS[hashOid]
  if (!hashAlgorithm) throw new Error('unsupported LDS hash algorithm')

  const dataGroupHashes = new Map<number, Uint8Array>()
  for (const entry of asSequence(dgHashes)) {
    const [num, value] = asSequence(entry)
    if (!(num instanceof asn1js.Integer) || !(value instanceof asn1js.OctetString)) throw new Error('bad DG hash')
    const n = num.valueBlock.valueDec
    if (dataGroupHashes.has(n)) throw new Error('duplicate DG hash')
    dataGroupHashes.set(n, octetStringBytes(value))
  }
  return { hashAlgorithm, dataGroupHashes }
}

function decodeWithPadding(der: Uint8Array): asn1js.AsnType {
  const { offset, result } = asn1js.fromBER(der)
  if (offset === -1 || result.error) throw new Error('bad DER')
  for (let i = offset; i < der.byteLength; i++) {
    if (der[i] !== 0x00 && der[i] !== 0xff) throw new Error('trailing data after SOD')
  }
  return result
}

function decodeExact(der: Uint8Array): asn1js.AsnType {
  const { offset, result } = asn1js.fromBER(der)
  if (offset === -1 || result.error || offset !== der.byteLength) throw new Error('bad DER')
  return result
}

function asSequence(node: asn1js.AsnType): asn1js.AsnType[] {
  if (!(node instanceof asn1js.Sequence)) throw new Error('expected SEQUENCE')
  return node.valueBlock.value
}

/** Primitive or constructed (BER) OCTET STRING contents. */
function octetStringBytes(os: asn1js.OctetString): Uint8Array {
  return new Uint8Array(os.getValue())
}
