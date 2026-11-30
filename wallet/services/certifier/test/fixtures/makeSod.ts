import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { buildDg1 } from '../../src/pa/dg1'
import { HASH_OIDS, OID_LDS_SECURITY_OBJECT, OID_SIGNED_DATA } from '../../src/pa/sod'

export type FixtureAlg =
  | 'ecdsa-p256-sha256'
  | 'ecdsa-p384-sha384'
  | 'rsa-pkcs1-sha256'
  | 'rsa-pkcs1-sha512'
  | 'rsa-pss-sha256'

interface AlgSpec {
  keyGen: EcKeyGenParams | RsaHashedKeyGenParams
  hash: string
}

const RSA_E = Uint8Array.of(1, 0, 1)
const ALGS: Record<FixtureAlg, AlgSpec> = {
  'ecdsa-p256-sha256': { keyGen: { name: 'ECDSA', namedCurve: 'P-256' }, hash: 'SHA-256' },
  'ecdsa-p384-sha384': { keyGen: { name: 'ECDSA', namedCurve: 'P-384' }, hash: 'SHA-384' },
  'rsa-pkcs1-sha256': {
    keyGen: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: RSA_E, hash: 'SHA-256' },
    hash: 'SHA-256'
  },
  'rsa-pkcs1-sha512': {
    keyGen: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: RSA_E, hash: 'SHA-512' },
    hash: 'SHA-512'
  },
  'rsa-pss-sha256': {
    keyGen: { name: 'RSA-PSS', modulusLength: 2048, publicExponent: RSA_E, hash: 'SHA-256' },
    hash: 'SHA-256'
  }
}

const subtle = globalThis.crypto.subtle
const DAY = 86_400_000

/**
 * Build a synthetic EF.SOD (0x77-wrapped CMS SignedData over an LDSSecurityObject)
 * signed by a fresh Document Signer whose cert is issued by a fresh self-signed CSCA.
 * - `tamperDg1`: the DG1 hash stored in the SOD is wrong (but properly signed).
 * - `foreignCsca`: the DS cert is issued by a different CSCA (same DN, other key) than the one returned.
 * - `badSignature`: the CMS signer signature is corrupted after signing.
 */
export async function makeSod(opts: {
  mrz: string
  tamperDg1?: boolean
  foreignCsca?: boolean
  badSignature?: boolean
  alg?: FixtureAlg
}): Promise<{ sodB64: string; cscaPem: string }> {
  const spec = ALGS[opts.alg ?? 'ecdsa-p256-sha256']
  const hashOid = Object.keys(HASH_OIDS).find((oid) => HASH_OIDS[oid] === spec.hash)!

  const cscaName = [
    ['2.5.4.6', 'UT'],
    ['2.5.4.3', 'Test CSCA']
  ] as const
  const dsName = [
    ['2.5.4.6', 'UT'],
    ['2.5.4.3', 'Test Document Signer']
  ] as const

  const cscaKeys = await genKeys(spec)
  const cscaCert = await makeCert({ subject: cscaName, issuer: cscaName, serial: 1, ca: true, keys: cscaKeys, signer: cscaKeys.privateKey, hash: spec.hash })

  const issuingKey = opts.foreignCsca ? (await genKeys(spec)).privateKey : cscaKeys.privateKey
  const dsKeys = await genKeys(spec)
  const dsCert = await makeCert({ subject: dsName, issuer: cscaName, serial: 2, ca: false, keys: dsKeys, signer: issuingKey, hash: spec.hash })

  // LDSSecurityObject
  const dg1Hash = new Uint8Array(await subtle.digest(spec.hash, buildDg1(opts.mrz)))
  if (opts.tamperDg1) dg1Hash[0]! ^= 0xff
  const dg2Hash = new Uint8Array(await subtle.digest(spec.hash, new TextEncoder().encode('synthetic DG2')))
  const dgEntry = (n: number, h: Uint8Array) =>
    new asn1js.Sequence({ value: [new asn1js.Integer({ value: n }), new asn1js.OctetString({ valueHex: h })] })
  const lds = new asn1js.Sequence({
    value: [
      new asn1js.Integer({ value: 0 }),
      new pkijs.AlgorithmIdentifier({ algorithmId: hashOid, algorithmParams: new asn1js.Null() }).toSchema(),
      new asn1js.Sequence({ value: [dgEntry(1, dg1Hash), dgEntry(2, dg2Hash)] })
    ]
  }).toBER(false)

  const signedData = new pkijs.SignedData({
    version: 3,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({
      eContentType: OID_LDS_SECURITY_OBJECT,
      eContent: new asn1js.OctetString({ valueHex: lds })
    }),
    certificates: [dsCert],
    signerInfos: [
      new pkijs.SignerInfo({
        version: 1,
        sid: new pkijs.IssuerAndSerialNumber({ issuer: dsCert.issuer, serialNumber: dsCert.serialNumber }),
        signedAttrs: new pkijs.SignedAndUnsignedAttributes({
          type: 0,
          attributes: [
            new pkijs.Attribute({
              type: '1.2.840.113549.1.9.3', // contentType
              values: [new asn1js.ObjectIdentifier({ value: OID_LDS_SECURITY_OBJECT })]
            }),
            new pkijs.Attribute({
              type: '1.2.840.113549.1.9.4', // messageDigest
              values: [new asn1js.OctetString({ valueHex: await subtle.digest(spec.hash, lds) })]
            })
          ]
        })
      })
    ]
  })
  await signedData.sign(dsKeys.privateKey, 0, spec.hash)

  if (opts.badSignature) {
    const sig = signedData.signerInfos[0]!.signature.valueBlock.valueHexView
    sig[sig.length - 1]! ^= 0x01
  }

  const contentInfo = new pkijs.ContentInfo({ contentType: OID_SIGNED_DATA, content: signedData.toSchema(true) })
  const efSod = new asn1js.Constructed({
    idBlock: { tagClass: 2, tagNumber: 23 }, // [APPLICATION 23] constructed = 0x77
    value: [contentInfo.toSchema()]
  }).toBER(false)

  return { sodB64: toB64(new Uint8Array(efSod)), cscaPem: toPem(cscaCert) }
}

type Name = readonly (readonly [string, string])[]

async function genKeys(spec: AlgSpec): Promise<CryptoKeyPair> {
  return (await subtle.generateKey(spec.keyGen, true, ['sign', 'verify'])) as CryptoKeyPair
}

async function makeCert(p: {
  subject: Name
  issuer: Name
  serial: number
  ca: boolean
  keys: CryptoKeyPair
  signer: CryptoKey
  hash: string
}): Promise<pkijs.Certificate> {
  const cert = new pkijs.Certificate()
  cert.version = 2
  cert.serialNumber = new asn1js.Integer({ value: p.serial })
  setName(cert.subject, p.subject)
  setName(cert.issuer, p.issuer)
  const now = Date.now()
  cert.notBefore.value = new Date(now - DAY)
  cert.notAfter.value = new Date(now + 365 * DAY)

  // keyUsage: CA → keyCertSign|cRLSign (0x06, 1 unused bit); DS → digitalSignature (0x80, 7 unused bits)
  const keyUsage = p.ca
    ? new asn1js.BitString({ unusedBits: 1, valueHex: Uint8Array.of(0x06) })
    : new asn1js.BitString({ unusedBits: 7, valueHex: Uint8Array.of(0x80) })
  cert.extensions = [
    new pkijs.Extension({ extnID: '2.5.29.15', critical: true, extnValue: keyUsage.toBER(false) }),
    ...(p.ca
      ? [
          new pkijs.Extension({
            extnID: '2.5.29.19',
            critical: true,
            extnValue: new pkijs.BasicConstraints({ cA: true, pathLenConstraint: 0 }).toSchema().toBER(false)
          })
        ]
      : [])
  ]

  await cert.subjectPublicKeyInfo.importKey(p.keys.publicKey)
  await cert.sign(p.signer, p.hash)
  return cert
}

function setName(target: pkijs.RelativeDistinguishedNames, name: Name): void {
  for (const [type, value] of name) {
    target.typesAndValues.push(new pkijs.AttributeTypeAndValue({ type, value: new asn1js.PrintableString({ value }) }))
  }
}

function toB64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function toPem(cert: pkijs.Certificate): string {
  const b64 = toB64(new Uint8Array(cert.toSchema().toBER(false)))
  return `-----BEGIN CERTIFICATE-----\n${b64.replace(/(.{64})/g, '$1\n')}\n-----END CERTIFICATE-----\n`
}
