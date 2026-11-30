import { constants, createHash, generateKeyPairSync, sign, type KeyObject } from 'node:crypto'
import * as asn1js from 'asn1js'
import * as pkijs from 'pkijs'
import { buildDg1 } from '../../src/pa/dg1'
import { OID_LDS_SECURITY_OBJECT, OID_SIGNED_DATA } from '../../src/pa/sod'

export type FixtureAlg =
  | 'ecdsa-p256-sha256'
  | 'ecdsa-p384-sha384'
  | 'ecdsa-brainpoolP256r1-explicit-sha256'
  | 'rsa-pkcs1-sha256'
  | 'rsa-pkcs1-sha512'
  | 'rsa-pss-sha256'

// Deliberately independent of src/pa/sig.ts so the fixture does not share the verifier's tables.
const HASH = {
  sha256: { oid: '2.16.840.1.101.3.4.2.1', saltLength: 32 },
  sha384: { oid: '2.16.840.1.101.3.4.2.2', saltLength: 48 },
  sha512: { oid: '2.16.840.1.101.3.4.2.3', saltLength: 64 }
} as const
type Hash = keyof typeof HASH

interface Signer {
  spki: Uint8Array<ArrayBuffer>
  hash: Hash
  sigAlg(): pkijs.AlgorithmIdentifier
  sign(data: Uint8Array): Uint8Array<ArrayBuffer>
}

const YEAR = 365 * 86_400_000
const at = (offsetMs: number) => new Date(Date.now() + offsetMs)

export interface MakeSodOptions {
  mrz: string
  /** SOD stores a wrong DG1 hash (properly signed). */
  tamperDg1?: boolean
  /** DS cert issued by a different CSCA key (same DN) than the one returned. */
  foreignCsca?: boolean
  /** CMS signer signature corrupted after signing. */
  badSignature?: boolean
  /** messageDigest/signature cover an LDS with a different DG1 hash; eContent carries the honest LDS. */
  tamperEContent?: boolean
  /** SignerInfo.signatureAlgorithm replaced by an unknown OID after signing. */
  unknownSigAlg?: boolean
  /**
   * SignerInfo.sid form: issuerAndSerialNumber (default); subjectKeyIdentifier taken from an SKI
   * extension on the DS cert (`skiExtension`, deliberately not the key hash); or SHA-1 of the DS
   * public key with no SKI extension (`keyHash`).
   */
  sid?: 'issuerSerial' | 'skiExtension' | 'keyHash'
  /**
   * DS cert's outer signatureAlgorithm re-encoded with NULL params after signing, so it no longer
   * equals the TBS-inner one while the signature itself still verifies (ECDSA ignores params).
   */
  dsOuterSigAlgMismatch?: boolean
  /** Country (C=) in the DS subject; default `UT` (matches the ICAO specimen issuing state `UTO`). */
  dsCountry?: string
  /** [notBefore, notAfter]; default [-10y, +10y]. */
  cscaValidity?: [Date, Date]
  /** [notBefore, notAfter]; default [-1y, +9y]. */
  dsValidity?: [Date, Date]
  alg?: FixtureAlg
}

/**
 * Build a synthetic EF.SOD (0x77-wrapped CMS SignedData over an LDSSecurityObject) signed by a
 * fresh Document Signer whose cert is issued by a fresh self-signed CSCA. All signing uses
 * node:crypto (OpenSSL), so brainpool curves with explicit EC parameters are available.
 */
export async function makeSod(opts: MakeSodOptions): Promise<{ sodB64: string; cscaPem: string }> {
  const alg = opts.alg ?? 'ecdsa-p256-sha256'
  const cscaName: Name = [
    ['2.5.4.6', 'UT'],
    ['2.5.4.3', 'Test CSCA']
  ]
  const dsName: Name = [
    ['2.5.4.6', opts.dsCountry ?? 'UT'],
    ['2.5.4.3', 'Test Document Signer']
  ]

  const csca = makeSigner(alg)
  const cscaCert = makeCert({
    subject: cscaName,
    issuer: cscaName,
    serial: 1,
    ca: true,
    spki: csca.spki,
    signer: csca,
    validity: opts.cscaValidity ?? [at(-10 * YEAR), at(10 * YEAR)]
  })

  const issuer = opts.foreignCsca ? makeSigner(alg) : csca
  const ds = makeSigner(alg)
  const skiExt = opts.sid === 'skiExtension' ? Uint8Array.from({ length: 20 }, (_, i) => 0xa0 + i) : undefined
  const dsCert = makeCert({
    subject: dsName,
    issuer: cscaName,
    serial: 2,
    ca: false,
    spki: ds.spki,
    signer: issuer,
    validity: opts.dsValidity ?? [at(-YEAR), at(9 * YEAR)],
    ski: skiExt
  })
  if (opts.dsOuterSigAlgMismatch) {
    dsCert.signatureAlgorithm = new pkijs.AlgorithmIdentifier({
      algorithmId: dsCert.signatureAlgorithm.algorithmId,
      algorithmParams: new asn1js.Null()
    })
  }
  const keyId =
    skiExt ??
    (opts.sid === 'keyHash'
      ? new Uint8Array(createHash('sha1').update(dsCert.subjectPublicKeyInfo.subjectPublicKey.valueBlock.valueHexView).digest())
      : undefined)

  const dg1Hash = digest(ds.hash, buildDg1(opts.mrz))
  const flipped = Uint8Array.from(dg1Hash, (b, i) => (i === 0 ? b ^ 0xff : b))
  const lds = buildLds(ds.hash, opts.tamperDg1 ? flipped : dg1Hash)
  const signedLds = opts.tamperEContent ? buildLds(ds.hash, flipped) : lds

  const digestAlg = () => new pkijs.AlgorithmIdentifier({ algorithmId: HASH[ds.hash].oid, algorithmParams: new asn1js.Null() })
  const signedAttrs = new pkijs.SignedAndUnsignedAttributes({
    type: 0,
    attributes: [
      new pkijs.Attribute({
        type: '1.2.840.113549.1.9.3', // contentType
        values: [new asn1js.ObjectIdentifier({ value: OID_LDS_SECURITY_OBJECT })]
      }),
      new pkijs.Attribute({
        type: '1.2.840.113549.1.9.4', // messageDigest
        values: [new asn1js.OctetString({ valueHex: digest(ds.hash, signedLds) })]
      })
    ]
  })
  // Signature input: signedAttrs DER with the [0] IMPLICIT tag replaced by SET (0x31).
  const toSign = new Uint8Array(signedAttrs.toSchema().toBER(false))
  toSign[0] = 0x31
  const signature = ds.sign(toSign)
  if (opts.badSignature) signature[signature.length - 1]! ^= 0x01

  const signerInfo = new pkijs.SignerInfo({
    version: keyId ? 3 : 1,
    sid: keyId
      ? new asn1js.Primitive({ idBlock: { tagClass: 3, tagNumber: 0 }, valueHex: keyId }) // [0] SubjectKeyIdentifier
      : new pkijs.IssuerAndSerialNumber({ issuer: dsCert.issuer, serialNumber: dsCert.serialNumber }),
    digestAlgorithm: digestAlg(),
    signedAttrs,
    signatureAlgorithm: opts.unknownSigAlg
      ? new pkijs.AlgorithmIdentifier({ algorithmId: '1.3.6.1.4.1.99999.1.1' })
      : ds.sigAlg(),
    signature: new asn1js.OctetString({ valueHex: signature })
  })

  const signedData = new pkijs.SignedData({
    version: 3,
    digestAlgorithms: [digestAlg()],
    encapContentInfo: new pkijs.EncapsulatedContentInfo({
      eContentType: OID_LDS_SECURITY_OBJECT,
      eContent: new asn1js.OctetString({ valueHex: lds })
    }),
    certificates: [dsCert],
    signerInfos: [signerInfo]
  })

  const contentInfo = new pkijs.ContentInfo({ contentType: OID_SIGNED_DATA, content: signedData.toSchema(true) })
  const efSod = new asn1js.Constructed({
    idBlock: { tagClass: 2, tagNumber: 23 }, // [APPLICATION 23] constructed = 0x77
    value: [contentInfo.toSchema()]
  }).toBER(false)

  return { sodB64: toB64(new Uint8Array(efSod)), cscaPem: toPem(cscaCert) }
}

type Name = (readonly [string, string])[]

function makeSigner(alg: FixtureAlg): Signer {
  const spkiOf = (k: KeyObject) => new Uint8Array(k.export({ type: 'spki', format: 'der' }))
  const ec = (namedCurve: string, hash: Hash, sigOid: string, explicit = false): Signer => {
    // paramEncoding 'explicit': the SPKI carries the full curve parameters instead of a named-curve OID
    const { publicKey, privateKey: key } = generateKeyPairSync('ec', {
      namedCurve,
      paramEncoding: explicit ? 'explicit' : 'named'
    })
    return {
      spki: spkiOf(publicKey),
      hash,
      sigAlg: () => new pkijs.AlgorithmIdentifier({ algorithmId: sigOid }),
      sign: (data) => new Uint8Array(sign(hash, data, { key, dsaEncoding: 'der' }))
    }
  }
  const rsa = (hash: Hash, pss: boolean): Signer => {
    const { publicKey, privateKey: key } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    const hashId = () => new pkijs.AlgorithmIdentifier({ algorithmId: HASH[hash].oid, algorithmParams: new asn1js.Null() })
    return {
      spki: spkiOf(publicKey),
      hash,
      sigAlg: () =>
        pss
          ? new pkijs.AlgorithmIdentifier({
              algorithmId: '1.2.840.113549.1.1.10',
              algorithmParams: new pkijs.RSASSAPSSParams({
                hashAlgorithm: hashId(),
                maskGenAlgorithm: new pkijs.AlgorithmIdentifier({
                  algorithmId: '1.2.840.113549.1.1.8', // id-mgf1
                  algorithmParams: hashId().toSchema()
                }),
                saltLength: HASH[hash].saltLength
              }).toSchema()
            })
          : new pkijs.AlgorithmIdentifier({
              algorithmId: hash === 'sha256' ? '1.2.840.113549.1.1.11' : '1.2.840.113549.1.1.13',
              algorithmParams: new asn1js.Null()
            }),
      sign: (data) =>
        new Uint8Array(
          sign(
            hash,
            data,
            pss ? { key, padding: constants.RSA_PKCS1_PSS_PADDING, saltLength: HASH[hash].saltLength } : key
          )
        )
    }
  }
  switch (alg) {
    case 'ecdsa-p256-sha256':
      return ec('prime256v1', 'sha256', '1.2.840.10045.4.3.2')
    case 'ecdsa-p384-sha384':
      return ec('secp384r1', 'sha384', '1.2.840.10045.4.3.3')
    case 'ecdsa-brainpoolP256r1-explicit-sha256':
      return ec('brainpoolP256r1', 'sha256', '1.2.840.10045.4.3.2', true)
    case 'rsa-pkcs1-sha256':
      return rsa('sha256', false)
    case 'rsa-pkcs1-sha512':
      return rsa('sha512', false)
    case 'rsa-pss-sha256':
      return rsa('sha256', true)
  }
}

function makeCert(p: {
  subject: Name
  issuer: Name
  serial: number
  ca: boolean
  spki: Uint8Array<ArrayBuffer>
  signer: Signer
  validity: [Date, Date]
  ski?: Uint8Array
}): pkijs.Certificate {
  const cert = new pkijs.Certificate()
  cert.version = 2
  cert.serialNumber = new asn1js.Integer({ value: p.serial })
  setName(cert.subject, p.subject)
  setName(cert.issuer, p.issuer)
  cert.notBefore.value = p.validity[0]
  cert.notAfter.value = p.validity[1]

  // keyUsage: CA = keyCertSign|cRLSign (0x06, 1 unused bit); DS = digitalSignature (0x80, 7 unused bits)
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
      : []),
    ...(p.ski
      ? [new pkijs.Extension({ extnID: '2.5.29.14', extnValue: new asn1js.OctetString({ valueHex: p.ski }).toBER(false) })]
      : [])
  ]
  cert.subjectPublicKeyInfo = pkijs.PublicKeyInfo.fromBER(p.spki)
  cert.signature = p.signer.sigAlg()
  cert.signatureAlgorithm = p.signer.sigAlg()
  cert.tbsView = new Uint8Array(cert.encodeTBS().toBER(false))
  cert.signatureValue = new asn1js.BitString({ valueHex: p.signer.sign(cert.tbsView) })
  return cert
}

function buildLds(hash: Hash, dg1Hash: Uint8Array): Uint8Array<ArrayBuffer> {
  const entry = (n: number, h: Uint8Array) =>
    new asn1js.Sequence({ value: [new asn1js.Integer({ value: n }), new asn1js.OctetString({ valueHex: h })] })
  return new Uint8Array(
    new asn1js.Sequence({
      value: [
        new asn1js.Integer({ value: 0 }),
        new pkijs.AlgorithmIdentifier({ algorithmId: HASH[hash].oid, algorithmParams: new asn1js.Null() }).toSchema(),
        new asn1js.Sequence({ value: [entry(1, dg1Hash), entry(2, digest(hash, new TextEncoder().encode('synthetic DG2')))] })
      ]
    }).toBER(false)
  )
}

function digest(hash: Hash, data: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(createHash(hash).update(data).digest())
}

function setName(target: pkijs.RelativeDistinguishedNames, name: Name): void {
  for (const [type, value] of name) {
    target.typesAndValues.push(new pkijs.AttributeTypeAndValue({ type, value: new asn1js.PrintableString({ value }) }))
  }
}

function toB64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64')
}

function toPem(cert: pkijs.Certificate): string {
  const b64 = toB64(new Uint8Array(cert.toSchema().toBER(false)))
  return `-----BEGIN CERTIFICATE-----\n${b64.replace(/(.{64})/g, '$1\n').trim()}\n-----END CERTIFICATE-----\n`
}
