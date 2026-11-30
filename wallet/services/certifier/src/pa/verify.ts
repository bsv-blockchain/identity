import * as pkijs from 'pkijs'
import { buildDg1 } from './dg1'
import { parseSod, type ParsedSod } from './sod'

pkijs.setEngine('node-webcrypto', new pkijs.CryptoEngine({ name: 'node-webcrypto', crypto: globalThis.crypto }))

export type PaVerdict =
  | { ok: true; hashAlgorithm: string }
  | { ok: false; reason: 'sod-unparseable' | 'signature-invalid' | 'issuer-not-established' | 'dg1-mismatch' }

type FailReason = Extract<PaVerdict, { ok: false }>['reason']
const fail = (reason: FailReason): PaVerdict => ({ ok: false, reason })

/**
 * ICAO 9303 Passive Authentication re-verification:
 * 1. parse EF.SOD (CMS SignedData over an LDSSecurityObject),
 * 2. verify the signer signature (signed attrs + messageDigest) with the embedded DS cert,
 * 3. chain the DS cert to one of the trusted CSCA certs,
 * 4. compare hash(DG1 rebuilt from the MRZ) with the SOD's DG1 entry.
 * Never throws for bad input; never logs (the MRZ and SOD are PII).
 */
export async function verifyPassiveAuth(
  input: { sodB64: string; mrz: string },
  cscaPems: string[]
): Promise<PaVerdict> {
  let sod: ParsedSod
  try {
    sod = parseSod(fromB64(input.sodB64))
  } catch {
    return fail('sod-unparseable')
  }

  let dsCert: pkijs.Certificate
  try {
    const r = await sod.signedData.verify({ signer: 0, checkChain: false, extendedMode: true })
    if (r.signatureVerified !== true || !r.signerCertificate) return fail('signature-invalid')
    dsCert = r.signerCertificate
  } catch {
    // pkijs throws SignedDataVerifyError for a missing signer cert, messageDigest mismatch,
    // or an algorithm/key WebCrypto cannot handle.
    return fail('signature-invalid')
  }

  try {
    const trustedCerts = cscaPems.flatMap(parsePemCerts)
    if (trustedCerts.length === 0) return fail('issuer-not-established')
    const chain = await new pkijs.CertificateChainValidationEngine({ trustedCerts, certs: [dsCert] }).verify()
    if (!chain.result) return fail('issuer-not-established')
  } catch {
    return fail('issuer-not-established')
  }

  try {
    const expected = sod.lds.dataGroupHashes.get(1)
    if (!expected) return fail('dg1-mismatch')
    const actual = new Uint8Array(await globalThis.crypto.subtle.digest(sod.lds.hashAlgorithm, buildDg1(input.mrz)))
    if (!bytesEqual(actual, expected)) return fail('dg1-mismatch')
  } catch {
    return fail('dg1-mismatch')
  }

  return { ok: true, hashAlgorithm: sod.lds.hashAlgorithm }
}

/** Unparseable PEM blocks are skipped; an all-bad list ends up as no trust anchors. */
function parsePemCerts(pem: string): pkijs.Certificate[] {
  const blocks = pem.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g) ?? []
  return blocks.flatMap((block) => {
    try {
      const b64 = block.replace(/-----(BEGIN|END) CERTIFICATE-----/g, '')
      return [pkijs.Certificate.fromBER(fromB64(b64))]
    } catch {
      return []
    }
  })
}

function fromB64(b64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(b64.replace(/\s+/g, '')), (c) => c.charCodeAt(0))
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}
