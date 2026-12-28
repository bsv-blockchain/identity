import { describe, it, expect, vi } from 'vitest'
import {
  LockingScript, OP, PrivateKey, ProtoWallet, PublicKey, Spend, Transaction, UnlockingScript
} from '@bsv/sdk'
import type {
  AbortActionArgs, CreateActionArgs, CreateActionResult, CreateSignatureArgs, GetPublicKeyArgs,
  SignActionArgs, SignActionResult, WalletInterface
} from '@bsv/sdk'
import { createDid, recoverCompletedDid } from '../../src/did/create'
import type { DidCreationState, DidStore } from '../../src/did/create'
import { DID_CONTROLLER_KEY_ID, DID_PROTOCOL_ID, DID_SUBJECT_KEY_ID } from '../../src/did/constants'
import { didFromTxid, documentLockingScript, issuanceLockingScript } from '../../src/did/scripts'
import { buildDidDocument } from '../../src/did/document'

type Stage = DidCreationState['stage']

class MemStore implements DidStore {
  state: DidCreationState | null = null
  history: Stage[] = []
  /** Simulated crash: the state is persisted, then the process dies. */
  crashAfter: Stage | undefined
  async load(): Promise<DidCreationState | null> {
    return this.state === null ? null : structuredClone(this.state)
  }
  async save(s: DidCreationState): Promise<void> {
    this.state = structuredClone(s)
    this.history.push(s.stage)
    if (s.stage === this.crashAfter) {
      this.crashAfter = undefined
      throw new Error(`crash after ${s.stage}`)
    }
  }
}

const p2pkh = (): LockingScript => new LockingScript([{ op: OP.OP_1 }])

/**
 * Fakes only the action methods. Keys and signatures come from a real
 * ProtoWallet, so the hashing depth matches the production wallet.
 */
class FakeWallet {
  readonly proto: ProtoWallet
  issuanceCreates = 0
  documentCreates = 0
  sendWithCalls: string[][] = []
  sendOptions: CreateActionArgs['options'][] = []
  signedDocument?: { txid: string; rawTx: number[] }
  aborted: string[] = []
  spendValid: boolean[] = []
  documentArgs: CreateActionArgs[] = []
  failSend = false
  abortFails = false
  onFirstSend: (() => void) | undefined
  private readonly funding: Transaction
  private readonly pending = new Map<string, { tx: Transaction; index: number }>()

  /** issuanceIndex: position of the issuance input in the document tx (funding input fills the other). */
  constructor(root: PrivateKey, private readonly issuanceIndex = 1) {
    this.proto = new ProtoWallet(root)
    this.funding = new Transaction()
    for (let i = 0; i < 2; i++) this.funding.addOutput({ lockingScript: p2pkh(), satoshis: 1000 })
  }

  getPublicKey = (args: GetPublicKeyArgs) => this.proto.getPublicKey(args)
  createSignature = (args: CreateSignatureArgs) => this.proto.createSignature(args)

  private buildOutputs(tx: Transaction, args: CreateActionArgs): void {
    const requested = (args.outputs ?? []).map(o => ({
      lockingScript: LockingScript.fromHex(o.lockingScript), satoshis: o.satoshis
    }))
    const change = { lockingScript: p2pkh(), satoshis: 900 }
    // Mimic output randomisation: requested outputs are first only when it is off.
    const outs = args.options?.randomizeOutputs === false ? [...requested, change] : [change, ...requested]
    outs.forEach(o => tx.addOutput(o))
  }

  async createAction(args: CreateActionArgs): Promise<CreateActionResult> {
    const sendWith = args.options?.sendWith
    if (sendWith !== undefined) {
      if (this.sendWithCalls.length === 0) this.onFirstSend?.()
      this.sendWithCalls.push(sendWith)
      this.sendOptions.push(args.options)
      return {
        sendWithResults: sendWith.map(txid => ({ txid, status: this.failSend ? 'failed' : 'unproven' }))
      }
    }
    if (args.inputs === undefined) {
      this.issuanceCreates++
      expect(args.options?.noSend).toBe(true)
      const tx = new Transaction()
      tx.addInput({ sourceTransaction: this.funding, sourceOutputIndex: 0, unlockingScript: new UnlockingScript() })
      this.buildOutputs(tx, args)
      return { txid: tx.id('hex'), tx: tx.toAtomicBEEF() }
    }
    this.documentCreates++
    this.documentArgs.push(args)
    const issuance = Transaction.fromAtomicBEEF(args.inputBEEF!)
    expect(args.inputs).toEqual([
      expect.objectContaining({ outpoint: `${issuance.id('hex')}.0`, unlockingScriptLength: 149 })
    ])
    const tx = new Transaction()
    const fundingIn = { sourceTransaction: this.funding, sourceOutputIndex: 1, unlockingScript: new UnlockingScript() }
    const issuanceIn = { sourceTransaction: issuance, sourceOutputIndex: 0, unlockingScript: new UnlockingScript() }
    if (this.issuanceIndex === 0) { tx.addInput(issuanceIn); tx.addInput(fundingIn) } else { tx.addInput(fundingIn); tx.addInput(issuanceIn) }
    this.buildOutputs(tx, args)
    const reference = `ref-${this.documentCreates}`
    this.pending.set(reference, { tx, index: this.issuanceIndex })
    return { signableTransaction: { tx: tx.toAtomicBEEF(), reference } }
  }

  async signAction(args: SignActionArgs): Promise<SignActionResult> {
    const p = this.pending.get(args.reference)
    if (p === undefined) throw new Error('unknown reference')
    expect(Object.keys(args.spends)).toEqual([String(p.index)])
    expect(args.options?.noSend).toBe(true)
    const { tx, index } = p
    const unlockingScript = UnlockingScript.fromHex(args.spends[index]!.unlockingScript)
    tx.inputs[index]!.unlockingScript = unlockingScript
    const src = tx.inputs[index]!.sourceTransaction!
    let ok: boolean
    try {
      ok = new Spend({
        sourceTXID: src.id('hex'),
        sourceOutputIndex: 0,
        sourceSatoshis: src.outputs[0]!.satoshis!,
        lockingScript: src.outputs[0]!.lockingScript,
        transactionVersion: tx.version,
        otherInputs: tx.inputs.filter((_, i) => i !== index),
        outputs: tx.outputs,
        inputIndex: index,
        unlockingScript,
        inputSequence: tx.inputs[index]!.sequence ?? 0xffffffff,
        lockTime: tx.lockTime
      }).validate()
    } catch {
      ok = false
    }
    this.spendValid.push(ok)
    if (!ok) throw new Error('unlocking script does not validate')
    this.pending.delete(args.reference)
    this.signedDocument = { txid: tx.id('hex'), rawTx: tx.toBinary() }
    return { txid: tx.id('hex'), tx: tx.toBinary() }
  }

  async abortAction(args: AbortActionArgs): Promise<{ aborted: true }> {
    if (this.abortFails || !this.pending.delete(args.reference)) throw new Error('no such action')
    this.aborted.push(args.reference)
    return { aborted: true }
  }

  get asWallet(): WalletInterface {
    return this as unknown as WalletInterface
  }
}

const ROOT = PrivateKey.fromRandom()

async function keys(w: FakeWallet): Promise<{ s: PublicKey; c: PublicKey }> {
  const get = async (keyID: string) => PublicKey.fromString(
    (await w.proto.getPublicKey({ protocolID: DID_PROTOCOL_ID, keyID, counterparty: 'self' })).publicKey
  )
  return { s: await get(DID_SUBJECT_KEY_ID), c: await get(DID_CONTROLLER_KEY_ID) }
}

describe('createDid', () => {
  it('reconciles an action whose reply arrived before a failed save', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const save = store.save.bind(store)
    const create = vi.spyOn(w, 'createAction')
    store.save = async s => {
      if (s.stage === 'issuance-signed') throw new Error('disk full')
      await save(s)
    }
    await expect(createDid(w.asWallet, store)).rejects.toThrow('disk full')
    await expect(createDid(w.asWallet, store)).rejects.toMatchObject({ name: 'DidHistoryPending' })
    store.save = save
    const action = await create.mock.results[0]!.value
    const recoverIssuance = vi.fn(async () => ({ tx: action.tx!, txid: action.txid! }))
    const result = await createDid(w.asWallet, Object.assign(store, { recoverIssuance }))
    expect(recoverIssuance).toHaveBeenCalledWith(create.mock.calls[0]![0].description)
    expect(result.issuanceTxid).toBe(action.txid)
    expect(w.issuanceCreates).toBe(1)
  })

  it('resumes an intent with no action only after the provider confirms absence', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    store.crashAfter = 'issuance-pending'
    await expect(createDid(w.asWallet, store)).rejects.toThrow()
    expect(w.issuanceCreates).toBe(0)
    await createDid(w.asWallet, Object.assign(store, { recoverIssuance: async () => null }))
    expect(w.issuanceCreates).toBe(1)
  })

  it('reuses a document already signed when the next save failed', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const save = store.save.bind(store)
    const sign = vi.spyOn(w, 'signAction')
    store.save = async s => {
      if (s.stage === 'document-signed') throw new Error('disk full')
      await save(s)
    }
    await expect(createDid(w.asWallet, store)).rejects.toThrow('disk full')
    store.save = save
    const signed = await sign.mock.results[0]!.value
    const recoverDocument = vi.fn(async () => ({ status: 'signed' as const, txid: signed.txid!, rawTx: signed.tx! }))
    const result = await createDid(w.asWallet, Object.assign(store, { recoverDocument }))
    expect(recoverDocument).toHaveBeenCalledWith('reference', sign.mock.calls[0]![0].reference)
    expect(result.documentTxid).toBe(signed.txid)
    expect(w.documentCreates).toBe(1)
    expect(sign).toHaveBeenCalledOnce()
  })

  it('happy path saves states in order', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const r = await createDid(w.asWallet, store)
    expect(store.history).toEqual(['issuance-pending', 'issuance-signed', 'issuance-sent', 'document-intent', 'document-pending', 'document-signed', 'done'])
    expect(r.did).toBe('did:bsv:' + r.issuanceTxid)
    expect(store.state).toEqual({ stage: 'done', ...r })
    expect(w.sendWithCalls).toEqual([[r.issuanceTxid], [r.documentTxid]])

    const { s, c } = await keys(w)
    const doc = w.documentArgs[0]!
    expect(doc.outputs).toEqual([expect.objectContaining({
      lockingScript: documentLockingScript(s, c, JSON.stringify(buildDidDocument(didFromTxid(r.issuanceTxid), s))).toHex(),
      satoshis: 1
    })])
    const issuance = Transaction.fromAtomicBEEF(doc.inputBEEF!)
    expect(issuance.id('hex')).toBe(r.issuanceTxid)
    expect(issuance.outputs[0]!.lockingScript.toHex()).toBe(issuanceLockingScript(s, c).toHex())
  })

  it.each(['issuance-signed', 'issuance-sent', 'document-pending', 'document-signed'] as const)(
    'resumes after crash at %s',
    async stage => {
      const w = new FakeWallet(ROOT)
      const store = new MemStore()
      store.crashAfter = stage
      await expect(createDid(w.asWallet, store)).rejects.toThrow(`crash after ${stage}`)
      const r = await createDid(w.asWallet, store)
      expect(w.issuanceCreates).toBe(1)
      expect(store.state).toEqual({ stage: 'done', ...r })
      expect(r.did).toBe(didFromTxid(r.issuanceTxid))
      if (stage === 'document-pending') {
        expect(w.aborted).toEqual(['ref-1'])
        expect(w.documentCreates).toBe(2)
      } else {
        expect(w.documentCreates).toBe(1)
      }
    }
  )

  it('does not request another document when releasing the prior action fails', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    store.crashAfter = 'document-pending'
    await expect(createDid(w.asWallet, store)).rejects.toThrow()
    w.abortFails = true
    await expect(createDid(w.asWallet, store)).rejects.toMatchObject({ name: 'DidHistoryPending' })
    expect(w.documentCreates).toBe(1)
  })

  it('finds and releases the exact reserved document when saving its reference failed', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const save = store.save.bind(store)
    store.save = async s => {
      if (s.stage === 'document-pending') throw new Error('disk full')
      await save(s)
    }
    await expect(createDid(w.asWallet, store)).rejects.toThrow('disk full')
    expect(store.state?.stage).toBe('document-intent')
    store.save = save
    const recoverDocument = vi.fn(async () => ({ status: 'unsigned' as const, reference: 'ref-1' }))
    const result = await createDid(w.asWallet, Object.assign(store, { recoverDocument }))
    expect(recoverDocument).toHaveBeenCalledWith('description', w.documentArgs[0]!.description)
    expect(w.aborted).toEqual(['ref-1'])
    expect(w.issuanceCreates).toBe(1)
    expect(store.state).toEqual({ stage: 'done', ...result })
  })

  it.each([false, true])('checks an already signed document after a lost save (wrong ID=%s)', async wrong => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const save = store.save.bind(store)
    store.save = async s => {
      if (s.stage === 'document-signed') throw new Error('disk full')
      await save(s)
    }
    await expect(createDid(w.asWallet, store)).rejects.toThrow('disk full')
    store.save = save
    const signed = w.signedDocument!
    const recoverDocument = vi.fn(async () => ({
      status: 'signed' as const, rawTx: signed.rawTx, txid: wrong ? 'aa'.repeat(32) : signed.txid
    }))
    const retry = createDid(w.asWallet, Object.assign(store, { recoverDocument }))
    if (wrong) await expect(retry).rejects.toMatchObject({ name: 'DidHistoryPending' })
    else await expect(retry).resolves.toMatchObject({ documentTxid: signed.txid })
    expect(recoverDocument).toHaveBeenCalledWith('reference', 'ref-1')
    expect(w.aborted).toEqual([])
    expect(w.documentCreates).toBe(1)
    expect(w.sendWithCalls).toHaveLength(wrong ? 1 : 2)
  })

  it('reconstructs the exact acknowledged pair without issuing again', async () => {
    const w = new FakeWallet(ROOT)
    const result = await createDid(w.asWallet, new MemStore())
    const first = Transaction.fromAtomicBEEF(w.documentArgs[0]!.inputBEEF!).toBinary()
    const history = { ...result, first, second: w.signedDocument!.rawTx }
    await expect(recoverCompletedDid(w.asWallet, history)).resolves.toEqual({ stage: 'done', ...result })
    const altered = Transaction.fromBinary(history.second)
    altered.inputs.find(input => input.sourceTXID === result.issuanceTxid)!.unlockingScript = UnlockingScript.fromHex('51')
    await expect(recoverCompletedDid(w.asWallet, {
      ...history, second: altered.toBinary(), documentTxid: altered.id('hex')
    })).rejects.toThrow()
    await expect(recoverCompletedDid(w.asWallet, { ...history, documentTxid: 'ab'.repeat(32) })).rejects.toThrow()
    expect(w.documentCreates).toBe(1)
  })

  it('does not replace a known reservation when the provider lost its reference', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    store.crashAfter = 'document-pending'
    await expect(createDid(w.asWallet, store)).rejects.toThrow()
    const retry = Object.assign(store, { recoverDocument: async () => null })
    await expect(createDid(w.asWallet, retry)).rejects.toMatchObject({ name: 'DidHistoryPending' })
    expect(w.documentCreates).toBe(1)
  })

  it('issuance state saved before first send', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    let seen: Stage | undefined
    w.onFirstSend = () => { seen = store.state?.stage }
    await createDid(w.asWallet, store)
    expect(seen).toBe('issuance-signed')
  })

  it('a failed send throws and keeps the resumable state', async () => {
    const w = new FakeWallet(ROOT)
    w.failSend = true
    const store = new MemStore()
    await expect(createDid(w.asWallet, store)).rejects.toThrow(/failed/)
    expect(store.state?.stage).toBe('issuance-signed')
  })

  it('broadcasts without delay so a failed broadcast surfaces before the stage advances', async () => {
    const w = new FakeWallet(ROOT)
    await createDid(w.asWallet, new MemStore())
    expect(w.sendOptions).toHaveLength(2)
    for (const o of w.sendOptions) expect(o?.acceptDelayedBroadcast).toBe(false)
  })

  it.each(['missing', 'empty', 'sending', 'unrelated'])('resumes a signed document after a %s response', async kind => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const txid = 'ab'.repeat(32)
    store.state = { stage: 'document-signed', issuanceTxid: '12'.repeat(32), documentTxid: txid }
    const result: CreateActionResult = kind === 'missing' ? {} : { sendWithResults: kind === 'empty' ? [] :
      [kind === 'sending' ? { txid, status: 'sending' } : { txid: '00'.repeat(32), status: 'unproven' }] }
    vi.spyOn(w, 'createAction').mockResolvedValueOnce(result)
    await expect(createDid(w.asWallet, store)).rejects.toMatchObject({ name: 'DidSendPending' })
    expect(store.state.stage).toBe('document-signed')
    await expect(createDid(w.asWallet, store)).resolves.toMatchObject({ documentTxid: txid })
    expect(w.issuanceCreates + w.documentCreates).toBe(0)
  })

  it('done state returns without touching the wallet', async () => {
    const w = new FakeWallet(ROOT)
    const store = new MemStore()
    const r = await createDid(w.asWallet, store)
    const sends = w.sendWithCalls.length
    expect(await createDid(w.asWallet, store)).toEqual(r)
    expect(w.issuanceCreates).toBe(1)
    expect(w.documentCreates).toBe(1)
    expect(w.sendWithCalls.length).toBe(sends)
  })

  it.each([0, 1])('wallet signatures validate (issuance input at index %i)', async index => {
    const w = new FakeWallet(ROOT, index)
    await createDid(w.asWallet, new MemStore())
    expect(w.spendValid).toEqual([true])
  })
})
