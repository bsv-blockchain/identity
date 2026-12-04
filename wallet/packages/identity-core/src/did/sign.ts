import { Hash, OP, Transaction, TransactionSignature, UnlockingScript } from '@bsv/sdk'
import type { LockingScript } from '@bsv/sdk'

const SCOPE = TransactionSignature.SIGHASH_ALL | TransactionSignature.SIGHASH_FORKID // 0x41

/**
 * Digest for a did:bsv spend (method §3.5): BIP143-style preimage with
 * SIGHASH_ALL|FORKID, scriptCode = the ENTIRE locking script (incl. OP_RETURN
 * and all pushes).
 *
 * Hash depth: returns hash256(preimage) (double SHA-256). This is the FINAL
 * value that gets signed, so sign it with no further hashing, i.e.
 * wallet.createSignature({ hashToDirectlySign }) or ECDSA.sign(new BigNumber(d), key).
 * Do NOT pass it to PrivateKey.sign(), which sha256-hashes its input again.
 */
export function spendSighash(
  tx: Transaction,
  inputIndex: number,
  sourceLockingScript: LockingScript,
  sourceSatoshis: number
): number[] {
  const input = tx.inputs[inputIndex]
  if (input === undefined) throw new Error(`no input at index ${inputIndex}`)
  const sourceTXID = input.sourceTXID ?? input.sourceTransaction?.id('hex')
  if (sourceTXID === undefined) throw new Error('input has no source txid')
  const preimage = TransactionSignature.format({
    sourceTXID,
    sourceOutputIndex: input.sourceOutputIndex,
    sourceSatoshis,
    transactionVersion: tx.version,
    otherInputs: tx.inputs.filter((_, i) => i !== inputIndex),
    outputs: tx.outputs,
    inputIndex,
    subscript: sourceLockingScript,
    inputSequence: input.sequence ?? 0xffffffff,
    lockTime: tx.lockTime,
    scope: SCOPE
  })
  return Hash.hash256(preimage)
}

/** OP_0 <sigS||0x41> <sigC||0x41>; DER signatures in key order, subject first. */
export function multisigUnlock(sigs: number[][]): UnlockingScript {
  return new UnlockingScript([
    { op: OP.OP_0 },
    ...sigs.map(sig => {
      const data = [...sig, SCOPE]
      return { op: data.length, data }
    })
  ])
}
