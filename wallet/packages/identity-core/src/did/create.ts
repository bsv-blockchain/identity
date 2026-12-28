import { PublicKey, Random, Spend, Transaction, Utils } from '@bsv/sdk'
import type { LockingScript, WalletInterface } from '@bsv/sdk'
import { DID_CONTROLLER_KEY_ID, DID_OUTPUT_SATS, DID_PROTOCOL_ID, DID_SUBJECT_KEY_ID } from './constants'
import { didFromTxid, documentLockingScript, issuanceLockingScript } from './scripts'
import { buildDidDocument } from './document'
import { multisigUnlock, spendSighash } from './sign'

export type DidCreationState =
  | { stage: 'issuance-pending'; description: string }
  | { stage: 'issuance-signed'; issuanceTxid: string; issuanceBeef: number[] }
  | { stage: 'issuance-sent'; issuanceTxid: string; issuanceBeef: number[] }
  | { stage: 'document-intent'; issuanceTxid: string; issuanceBeef: number[]; description: string }
  | { stage: 'document-pending'; issuanceTxid: string; issuanceBeef: number[]; reference: string }
  | { stage: 'document-signed'; issuanceTxid: string; documentTxid: string }
  | { stage: 'done'; did: string; issuanceTxid: string; documentTxid: string }

export interface DidStore {
  load(): Promise<DidCreationState | null>
  save(s: DidCreationState): Promise<void>
  /** null means the local provider positively established that no action survives. */
  recoverIssuance?(description: string): Promise<{ txid: string; tx: number[] } | null>
  recoverDocument?(field: 'reference' | 'description', value: string): Promise<
    { status: 'unsigned'; reference: string } | { status: 'signed'; txid: string; rawTx: number[] } | null
  >
}

/** OP_0 + 2 x (1-byte push + up to 72-byte DER + sighash byte). */
const UNLOCK_LEN = 149

async function didKey(wallet: WalletInterface, keyID: string): Promise<PublicKey> {
  const { publicKey } = await wallet.getPublicKey({ protocolID: DID_PROTOCOL_ID, keyID, counterparty: 'self' })
  return PublicKey.fromString(publicKey)
}

async function sign(wallet: WalletInterface, keyID: string, digest: number[]): Promise<number[]> {
  const { signature } = await wallet.createSignature({
    hashToDirectlySign: digest, protocolID: DID_PROTOCOL_ID, keyID, counterparty: 'self'
  })
  return signature
}

async function send(wallet: WalletInterface, txid: string): Promise<void> {
  const { sendWithResults } = await wallet.createAction({
    description: 'Broadcast did:bsv transaction',
    // No delayed broadcast: a failure must throw here, before the caller saves the next stage.
    options: { sendWith: [txid], acceptDelayedBroadcast: false }
  })
  const matching = (sendWithResults ?? []).filter(r => r.txid === txid)
  const failed = matching.filter(r => r.status === 'failed')
  if (failed.length > 0) throw new Error(`broadcast failed: ${failed.map(r => r.txid).join(', ')}`)
  // Only an acknowledgement for this transaction advances the signed
  // stage. The wallet's unproven status is not a chain confirmation.
  if (matching.length !== 1 || matching[0]?.status !== 'unproven') {
    throw Object.assign(new Error('Waiting for transaction acknowledgement'), { name: 'DidSendPending' })
  }
}

function assertOutput0(tx: Transaction, expected: LockingScript, what: string): void {
  if (tx.outputs[0]?.lockingScript.toHex() !== expected.toHex()) {
    throw new Error(`${what} output 0 is not the expected did:bsv locking script`)
  }
}

function matchesDocument(tx: Transaction, id: string, subject: PublicKey, controller: PublicKey) {
  const script = documentLockingScript(subject, controller, JSON.stringify(buildDidDocument(didFromTxid(id), subject)))
  return tx.outputs[0]?.satoshis === DID_OUTPUT_SATS && tx.outputs[0].lockingScript.toHex() === script.toHex() &&
    tx.inputs.some(i => i.sourceTXID === id && i.sourceOutputIndex === 0 && !!i.unlockingScript?.toHex())
}

/** Recover only from the wallet's acknowledged pair, without requesting a new action. */
export async function recoverCompletedDid(wallet: WalletInterface, history: {
  issuanceTxid: string; documentTxid: string; first: number[]; second: number[]
}): Promise<Extract<DidCreationState, { stage: 'done' }>> {
  const { issuanceTxid, documentTxid } = history
  const subject = await didKey(wallet, DID_SUBJECT_KEY_ID)
  const controller = await didKey(wallet, DID_CONTROLLER_KEY_ID)
  const issuance = Transaction.fromBinary(history.first)
  const document = Transaction.fromBinary(history.second)
  assertOutput0(issuance, issuanceLockingScript(subject, controller), 'issuance')
  if (issuance.id('hex') !== issuanceTxid || issuance.outputs[0]?.satoshis !== DID_OUTPUT_SATS ||
      document.id('hex') !== documentTxid || !matchesDocument(document, issuanceTxid, subject, controller)) {
    throw new Error('Unverified digital ID history')
  }
  // The portable history can arrive without a local wallet transaction log.
  // Check authorization of the document spend independently of its txid.
  const refs = document.inputs.filter(input => input.sourceTXID === issuanceTxid && input.sourceOutputIndex === 0)
  const input = refs[0]
  if (refs.length !== 1 || !input?.unlockingScript || !new Spend({
    sourceTXID: issuanceTxid, sourceOutputIndex: 0, sourceSatoshis: DID_OUTPUT_SATS,
    lockingScript: issuance.outputs[0]!.lockingScript, transactionVersion: document.version,
    otherInputs: document.inputs.filter(item => item !== input), outputs: document.outputs,
    inputIndex: document.inputs.indexOf(input), unlockingScript: input.unlockingScript,
    inputSequence: input.sequence ?? 0xffffffff, lockTime: document.lockTime
  }).validate()) throw new Error('Unverified document spend')
  return { stage: 'done', did: didFromTxid(issuanceTxid), issuanceTxid, documentTxid }
}

/**
 * Creates a did:bsv: issuance tx, then the document tx spending issuance
 * output 0. Each step is persisted via `store` before the next irreversible
 * wallet call, so a crash at any point resumes from the stored stage and never
 * creates a second issuance.
 */
export async function createDid(
  wallet: WalletInterface,
  store: DidStore
): Promise<{ did: string; issuanceTxid: string; documentTxid: string }> {
  let state = await store.load()
  if (state?.stage === 'done') {
    return { did: state.did, issuanceTxid: state.issuanceTxid, documentTxid: state.documentTxid }
  }
  const subjectPub = await didKey(wallet, DID_SUBJECT_KEY_ID)
  const controllerPub = await didKey(wallet, DID_CONTROLLER_KEY_ID)
  const issuanceLock = issuanceLockingScript(subjectPub, controllerPub)

  const fresh = state === null
  if (state === null) {
    state = { stage: 'issuance-pending', description: 'Create did:bsv identifier ' + Utils.toHex(Random(16)) }
    await store.save(state)
  }
  if (state.stage === 'issuance-pending') {
    if (!fresh && !store.recoverIssuance) {
      throw Object.assign(new Error('Check the previous issuance action'), { name: 'DidHistoryPending' })
    }
    const previous = fresh ? null : await store.recoverIssuance!(state.description)
    const res = previous ?? await wallet.createAction({
      description: state.description,
      outputs: [{
        lockingScript: issuanceLock.toHex(),
        satoshis: DID_OUTPUT_SATS,
        outputDescription: 'did:bsv issuance',
        basket: 'did'
      }],
      options: { noSend: true, randomizeOutputs: false }
    })
    if (res.txid === undefined || res.tx === undefined) throw new Error('issuance createAction returned no tx')
    const issuance = Transaction.fromAtomicBEEF(res.tx)
    if (issuance.id('hex') !== res.txid || issuance.outputs[0]?.satoshis !== DID_OUTPUT_SATS) {
      throw new Error('Unexpected issuance transaction')
    }
    assertOutput0(issuance, issuanceLock, 'issuance')
    state = { stage: 'issuance-signed', issuanceTxid: res.txid, issuanceBeef: Array.from(res.tx) }
    await store.save(state)
  }

  if (state.stage === 'issuance-signed') {
    await send(wallet, state.issuanceTxid)
    state = { stage: 'issuance-sent', issuanceTxid: state.issuanceTxid, issuanceBeef: state.issuanceBeef }
    await store.save(state)
  }

  if (state.stage === 'document-intent' || state.stage === 'document-pending') {
    const unresolved = () => Object.assign(new Error('Check the previous document action'), { name: 'DidHistoryPending' })
    if (!store.recoverDocument && state.stage === 'document-intent') throw unresolved()
    const prior = store.recoverDocument
      ? await (state.stage === 'document-intent'
        ? store.recoverDocument('description', state.description)
        : store.recoverDocument('reference', state.reference))
      : state.stage === 'document-pending' ? { status: 'unsigned' as const, reference: state.reference } : null
    if (prior?.status === 'signed') {
      const tx = Transaction.fromBinary(prior.rawTx)
      const id = state.issuanceTxid
      if (tx.id('hex') !== prior.txid || !matchesDocument(tx, id, subjectPub, controllerPub)) throw unresolved()
      state = { stage: 'document-signed', issuanceTxid: id, documentTxid: prior.txid }
      await store.save(state)
    } else {
      // A reference means the wallet previously reserved an input.
      // Absence alone does not establish that the reservation was released.
      if (!prior && state.stage === 'document-pending') throw unresolved()
      if (prior) {
        if (state.stage === 'document-pending' && prior.reference !== state.reference) throw unresolved()
        try {
          if (!(await wallet.abortAction({ reference: prior.reference })).aborted) throw unresolved()
        } catch { throw unresolved() }
      }
      state = { stage: 'issuance-sent', issuanceTxid: state.issuanceTxid, issuanceBeef: state.issuanceBeef }
      await store.save(state)
    }
  }

  if (state.stage === 'issuance-sent') {
    const { issuanceTxid, issuanceBeef } = state
    const did = didFromTxid(issuanceTxid)
    const docLock = documentLockingScript(subjectPub, controllerPub, JSON.stringify(buildDidDocument(did, subjectPub)))
    const description = 'Publish did:bsv document ' + Utils.toHex(Random(16))
    await store.save({ stage: 'document-intent', issuanceTxid, issuanceBeef, description })
    const res = await wallet.createAction({
      description,
      inputBEEF: issuanceBeef,
      inputs: [{ outpoint: `${issuanceTxid}.0`, inputDescription: 'did:bsv issuance', unlockingScriptLength: UNLOCK_LEN }],
      outputs: [{
        lockingScript: docLock.toHex(),
        satoshis: DID_OUTPUT_SATS,
        outputDescription: 'did:bsv document',
        basket: 'did'
      }],
      options: { randomizeOutputs: false }
    })
    const signable = res.signableTransaction
    if (signable === undefined) throw new Error('document createAction returned no signable transaction')
    state = { stage: 'document-pending', issuanceTxid, issuanceBeef, reference: signable.reference }
    await store.save(state)

    const tx = Transaction.fromAtomicBEEF(signable.tx)
    assertOutput0(tx, docLock, 'document')
    const index = tx.inputs.findIndex(i =>
      i.sourceOutputIndex === 0 && (i.sourceTXID ?? i.sourceTransaction?.id('hex')) === issuanceTxid)
    if (index < 0) throw new Error('signable document tx does not spend the issuance output')
    const digest = spendSighash(tx, index, issuanceLock, DID_OUTPUT_SATS)
    const unlock = multisigUnlock([
      await sign(wallet, DID_SUBJECT_KEY_ID, digest),
      await sign(wallet, DID_CONTROLLER_KEY_ID, digest)
    ])
    const signed = await wallet.signAction({
      reference: signable.reference,
      spends: { [index]: { unlockingScript: unlock.toHex() } },
      options: { noSend: true }
    })
    if (signed.txid === undefined) throw new Error('document signAction returned no txid')
    state = { stage: 'document-signed', issuanceTxid, documentTxid: signed.txid }
    await store.save(state)
  }

  if (state.stage === 'document-signed') {
    await send(wallet, state.documentTxid)
    state = {
      stage: 'done',
      did: didFromTxid(state.issuanceTxid),
      issuanceTxid: state.issuanceTxid,
      documentTxid: state.documentTxid
    }
    await store.save(state)
  }

  return { did: state.did, issuanceTxid: state.issuanceTxid, documentTxid: state.documentTxid }
}
