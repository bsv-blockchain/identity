import { describe, it, expect } from 'vitest'
import {
  BigNumber, ECDSA, LockingScript, OP, PrivateKey, Script, Spend, Transaction, UnlockingScript
} from '@bsv/sdk'
import { issuanceLockingScript } from '../../src/did/scripts'
import { spendSighash, multisigUnlock } from '../../src/did/sign'

const sKey = PrivateKey.fromRandom()
const cKey = PrivateKey.fromRandom()
const SATS = 1
const SOURCE_TXID = 'aa'.repeat(32)

function setup() {
  const lock = issuanceLockingScript(sKey.toPublicKey(), cKey.toPublicKey())
  const tx = new Transaction()
  tx.addInput({ sourceTXID: SOURCE_TXID, sourceOutputIndex: 0, sequence: 0xffffffff })
  tx.addOutput({ lockingScript: new LockingScript([{ op: OP.OP_1 }]), satoshis: SATS })
  return { lock, tx }
}

// The digest is the final value signed; sign it directly (no further hashing),
// exactly as wallet.createSignature({ hashToDirectlySign }) does.
const signDirect = (key: PrivateKey, digest: number[]): number[] =>
  ECDSA.sign(new BigNumber(digest), key, true).toDER() as number[]

function validate(lock: LockingScript, tx: Transaction, unlockingScript: UnlockingScript): boolean {
  return new Spend({
    sourceTXID: SOURCE_TXID,
    sourceOutputIndex: 0,
    sourceSatoshis: SATS,
    lockingScript: lock,
    transactionVersion: tx.version,
    otherInputs: [],
    outputs: tx.outputs,
    inputIndex: 0,
    unlockingScript,
    inputSequence: 0xffffffff,
    lockTime: tx.lockTime
  }).validate()
}

function tryValidate(lock: LockingScript, tx: Transaction, u: UnlockingScript): boolean {
  try { return validate(lock, tx, u) } catch { return false }
}

describe('did spend digest', () => {
  it('issuance output spends with both sigs', () => {
    const { lock, tx } = setup()
    const d = spendSighash(tx, 0, lock, SATS)
    expect(d).toHaveLength(32)
    const u = multisigUnlock([signDirect(sKey, d), signDirect(cKey, d)])
    expect(validate(lock, tx, u)).toBe(true)
  })

  it('truncated scriptCode fails', () => {
    const { lock, tx } = setup()
    const cut = new LockingScript(lock.chunks.slice(0, 5))
    const d = spendSighash(tx, 0, cut, SATS)
    const u = multisigUnlock([signDirect(sKey, d), signDirect(cKey, d)])
    expect(tryValidate(lock, tx, u)).toBe(false)
  })

  it('wrong key order fails', () => {
    const { lock, tx } = setup()
    const d = spendSighash(tx, 0, lock, SATS)
    const u = multisigUnlock([signDirect(cKey, d), signDirect(sKey, d)])
    expect(tryValidate(lock, tx, u)).toBe(false)
  })

  it('unlock is OP_0 then sigs with 0x41 appended', () => {
    const u = multisigUnlock([[0x30, 1], [0x30, 2]])
    expect(u.chunks[0]!.op).toBe(OP.OP_0)
    expect(u.chunks[1]!.data).toEqual([0x30, 1, 0x41])
    expect(u.chunks[2]!.data).toEqual([0x30, 2, 0x41])
  })
})
