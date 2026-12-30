import { certificateStatus, registerIssued } from './lifecycle'
import { createHash } from 'node:crypto'
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { Certificate, Hash, Script, Transaction, Utils, createNonce, type WalletInterface } from '@bsv/sdk'
import { PASSPORT_CERT_TYPE } from 'identity-core'

export class IssuancePending extends Error {}

const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const sorted = (record: Record<string, string>) => Object.keys(record).sort().map(k => [k, record[k]])

function syncDirectory(path: string) {
  const folder = openSync(path, 'r')
  try { fsyncSync(folder) } finally { closeSync(folder) }
}

function persist(path: string, value: unknown, append = false) {
  const fd = openSync(path, append ? 'a' : 'wx', 0o600)
  try {
    writeFileSync(fd, JSON.stringify(value) + '\n')
    fsyncSync(fd)
  } finally { closeSync(fd) }
  syncDirectory(dirname(path))
}

function load(path: string) {
  const text = readFileSync(path, 'utf8')
  if (!text.endsWith('\n')) throw new IssuancePending()
  return JSON.parse(text)
}

type Request = {
  wallet: WalletInterface
  issuedPath: string
  chain?: 'test' | 'main'
  subject: string
  holderDid: string
  document: string
  clientNonce: string
  fields: Record<string, string>
  masterKeyring: Record<string, string>
}

export async function issueOnce(request: Request) {
  const { wallet, issuedPath, chain, subject, holderDid, document, clientNonce, fields, masterKeyring } = request
  const { publicKey: certifier } = await wallet.getPublicKey({ identityKey: true })
  const operation = digest([chain, certifier, subject, holderDid, document, PASSPORT_CERT_TYPE])
  const fingerprint = digest([operation, clientNonce, sorted(fields), sorted(masterKeyring)])
  const folder = issuedPath + '.requests'
  mkdirSync(folder, { recursive: true, mode: 0o700 })
  syncDirectory(dirname(folder))
  const path = join(folder, operation)
  const draft = path + '.draft'
  const signed = path + '.signed'
  // Only the writer that creates the intent may prepare a new output.
  if (!existsSync(path)) {
    if (existsSync(draft) || existsSync(signed)) throw new IssuancePending()
    const serverNonce = await createNonce(wallet, subject)
    const { hmac } = await wallet.createHmac({
      data: Utils.toArray(clientNonce + serverNonce, 'base64'),
      protocolID: [2, 'certificate issuance'],
      keyID: serverNonce + clientNonce,
      counterparty: subject
    })
    const serialNumber = Utils.toBase64(hmac)
    const lockingScript = Script.fromASM(`OP_SHA256 ${Utils.toHex(Hash.sha256(serialNumber))} OP_EQUAL`).toHex()
    persist(path, { fingerprint, serialNumber, serverNonce })
    const { txid, tx } = await wallet.createAction({
      description: 'Certificate revocation',
      outputs: [{
        outputDescription: 'Certificate revocation outpoint', satoshis: 1, lockingScript,
        basket: 'certificate revocation', customInstructions: JSON.stringify({ serialNumber })
      }],
      options: { randomizeOutputs: false, noSend: true }
    })
    if (!tx || !txid) throw new IssuancePending()
    const parsed = Transaction.fromAtomicBEEF(tx)
    if (parsed.id('hex') !== txid || parsed.outputs[0]?.satoshis !== 1 ||
        parsed.outputs[0].lockingScript.toHex() !== lockingScript) throw new IssuancePending()
    persist(draft, { fingerprint, serialNumber, txid })
  }

  const intent = load(path)
  if (intent.fingerprint !== fingerprint || !existsSync(draft)) throw new IssuancePending()
  const { serialNumber, serverNonce } = intent
  const saved = load(draft)
  const { txid } = saved
  if (saved.fingerprint !== fingerprint || saved.serialNumber !== serialNumber ||
      typeof txid !== 'string' || !/^[0-9a-f]{64}$/.test(txid)) throw new IssuancePending()
  const certificate = new Certificate(PASSPORT_CERT_TYPE, serialNumber, subject, certifier, txid + '.0', fields)
  const replay = existsSync(signed)
  let tracked = true
  if (!replay) {
    const { sendWithResults } = await wallet.createAction({
      description: 'Submit certificate revocation output',
      options: { sendWith: [txid], acceptDelayedBroadcast: false }
    })
    const matches = sendWithResults?.filter(row => row.txid === txid)
    if (matches?.length !== 1 || matches[0]?.status !== 'unproven') throw new IssuancePending()
    await certificate.sign(wallet)
  } else {
    const receipt = load(signed)
    if (receipt.fingerprint !== fingerprint) throw new IssuancePending()
    tracked = receipt.tracked === true
    certificate.signature = receipt.signature
  }
  if (!certificate.signature || !await certificate.verify()) throw new IssuancePending()
  // The issuer runs a single writer. Publish the signature and append
  // synchronously. Only replay needs to reconcile a lost append response.
  const registry = { chain, issuer: certifier, issuedPath }
  if (!replay) {
    registerIssued(registry, serialNumber, subject)
    persist(signed, { fingerprint, signature: certificate.signature, tracked })
  } else if (tracked && certificateStatus(registry, serialNumber, subject, 'check') !== 'issued') {
    // A missing registry must never reactivate a suspended or retired card.
    throw new IssuancePending()
  }
  const log = replay && existsSync(issuedPath) ? readFileSync(issuedPath, 'utf8') : ''
  if (log && !log.endsWith('\n')) throw new IssuancePending()
  const prior = log.split('\n').filter(Boolean).map(line => JSON.parse(line)).find(row => row.serialNumber === serialNumber)
  if (prior && prior.holderDid !== holderDid) throw new IssuancePending()
  if (!prior) persist(issuedPath, { serialNumber, holderDid }, true)
  return { certificate, serverNonce }
}
