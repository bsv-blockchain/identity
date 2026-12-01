import { constants, createHash, createPublicKey, verify, type KeyObject, type VerifyKeyObjectInput } from 'node:crypto'
import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'

/**
 * Signature verification through node:crypto (OpenSSL), which, unlike WebCrypto, handles
 * brainpool curves and EC keys with explicit domain parameters (ICAO 9303-12 / BSI TR-03111).
 */

/**
 * Digest OIDs → display name (as reported in the verdict) and node:crypto name.
 *
 * SignerInfo.digestAlgorithm is not covered by the signature. A swap of it is blocked only because
 * every entry here has a distinct output length: the signed messageDigest attribute has a fixed
 * length, so a different hash can never produce an equal value. Adding a hash whose output length
 * equals an existing entry's (e.g. SHA-512/256 next to SHA-256, or SHA3-256) requires binding the
 * hash another way (e.g. requiring digestAlgorithm to match the signature algorithm's hash).
 */
export const DIGESTS: Record<string, { name: string; node: string }> = {
  '1.3.14.3.2.26': { name: 'SHA-1', node: 'sha1' },
  '2.16.840.1.101.3.4.2.4': { name: 'SHA-224', node: 'sha224' },
  '2.16.840.1.101.3.4.2.1': { name: 'SHA-256', node: 'sha256' },
  '2.16.840.1.101.3.4.2.2': { name: 'SHA-384', node: 'sha384' },
  '2.16.840.1.101.3.4.2.3': { name: 'SHA-512', node: 'sha512' }
}

const SHA1 = '1.3.14.3.2.26'
const SHA224 = '2.16.840.1.101.3.4.2.4'
const SHA256 = '2.16.840.1.101.3.4.2.1'
const SHA384 = '2.16.840.1.101.3.4.2.2'
const SHA512 = '2.16.840.1.101.3.4.2.3'

type Kind = 'pkcs1' | 'ecdsa-der' | 'ecdsa-plain'
/** Signature OID → [kind, digest OID]; digest `null` = taken from the context (e.g. SignerInfo.digestAlgorithm). */
const SIG_ALGS: Record<string, [Kind, string | null]> = {
  // RSA PKCS#1 v1.5
  '1.2.840.113549.1.1.1': ['pkcs1', null], // rsaEncryption used as a signature OID
  '1.2.840.113549.1.1.5': ['pkcs1', SHA1],
  '1.2.840.113549.1.1.14': ['pkcs1', SHA224],
  '1.2.840.113549.1.1.11': ['pkcs1', SHA256],
  '1.2.840.113549.1.1.12': ['pkcs1', SHA384],
  '1.2.840.113549.1.1.13': ['pkcs1', SHA512],
  // ECDSA, DER-encoded (r, s)
  '1.2.840.10045.2.1': ['ecdsa-der', null], // id-ecPublicKey used as a signature OID
  '1.2.840.10045.4.1': ['ecdsa-der', SHA1],
  '1.2.840.10045.4.3.1': ['ecdsa-der', SHA224],
  '1.2.840.10045.4.3.2': ['ecdsa-der', SHA256],
  '1.2.840.10045.4.3.3': ['ecdsa-der', SHA384],
  '1.2.840.10045.4.3.4': ['ecdsa-der', SHA512],
  // BSI TR-03111 ecdsa-plain-SHA*, r || s
  '0.4.0.127.0.7.1.1.4.1.1': ['ecdsa-plain', SHA1],
  '0.4.0.127.0.7.1.1.4.1.2': ['ecdsa-plain', SHA224],
  '0.4.0.127.0.7.1.1.4.1.3': ['ecdsa-plain', SHA256],
  '0.4.0.127.0.7.1.1.4.1.4': ['ecdsa-plain', SHA384],
  '0.4.0.127.0.7.1.1.4.1.5': ['ecdsa-plain', SHA512]
}
const RSASSA_PSS = '1.2.840.113549.1.1.10'
const MGF1 = '1.2.840.113549.1.1.8'

interface Scheme {
  hash: string
  options: Omit<VerifyKeyObjectInput, 'key'>
}

export type SigResult = 'valid' | 'invalid' | 'unsupported'

/**
 * Verify `signature` over `data` with the key in `spkiDer`. `contextDigestOid` supplies the
 * hash for signature OIDs that do not name one (rsaEncryption, id-ecPublicKey).
 * `unsupported` = algorithm or key that cannot be evaluated; `invalid` = evaluated and wrong.
 */
export function verifySignature(
  sigAlg: pkijs.AlgorithmIdentifier,
  contextDigestOid: string | undefined,
  spkiDer: Uint8Array,
  data: Uint8Array,
  signature: Uint8Array
): SigResult {
  let scheme: Scheme | null
  try {
    scheme = resolveScheme(sigAlg, contextDigestOid)
  } catch {
    scheme = null
  }
  if (!scheme) return 'unsupported'

  let key: KeyObject
  try {
    key = createPublicKey({ key: Buffer.from(spkiDer), format: 'der', type: 'spki' })
  } catch {
    return 'unsupported'
  }

  try {
    return verify(scheme.hash, data, { key, ...scheme.options }, signature) ? 'valid' : 'invalid'
  } catch {
    // Malformed signature or a key that does not fit the declared scheme.
    return 'invalid'
  }
}

export function digest(nodeHash: string, data: Uint8Array): Uint8Array {
  return new Uint8Array(createHash(nodeHash).update(data).digest())
}

function resolveScheme(sigAlg: pkijs.AlgorithmIdentifier, contextDigestOid: string | undefined): Scheme | null {
  if (sigAlg.algorithmId === RSASSA_PSS) return resolvePss(sigAlg)
  const entry = SIG_ALGS[sigAlg.algorithmId]
  if (!entry) return null
  const [kind, fixedDigest] = entry
  const hash = DIGESTS[fixedDigest ?? contextDigestOid ?? '']
  if (!hash) return null
  switch (kind) {
    case 'pkcs1':
      return { hash: hash.node, options: { padding: constants.RSA_PKCS1_PADDING } }
    case 'ecdsa-der':
      return { hash: hash.node, options: { dsaEncoding: 'der' } }
    case 'ecdsa-plain':
      return { hash: hash.node, options: { dsaEncoding: 'ieee-p1363' } }
  }
}

/** RSASSA-PSS-params; node:crypto uses MGF1 with the message hash, so anything else is unsupported. */
function resolvePss(sigAlg: pkijs.AlgorithmIdentifier): Scheme | null {
  const params =
    sigAlg.algorithmParams instanceof asn1js.Sequence
      ? new pkijs.RSASSAPSSParams({ schema: sigAlg.algorithmParams })
      : new pkijs.RSASSAPSSParams() // all defaults: SHA-1, MGF1-SHA-1, salt 20
  const hash = DIGESTS[params.hashAlgorithm.algorithmId]
  if (!hash || params.trailerField !== 1 || params.maskGenAlgorithm.algorithmId !== MGF1) return null
  const mgfHash = new pkijs.AlgorithmIdentifier({ schema: params.maskGenAlgorithm.algorithmParams }).algorithmId
  if (mgfHash !== params.hashAlgorithm.algorithmId) return null
  return {
    hash: hash.node,
    options: { padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: params.saltLength }
  }
}
