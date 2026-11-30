import { LockingScript, OP, Utils } from '@bsv/sdk'
import type { PublicKey, ScriptChunk } from '@bsv/sdk'
import { IDENTITY_CODE } from './constants'

const BSVDID = Utils.toArray('BSVDID', 'utf8')
const DID_RE = /^did:bsv:[0-9a-f]{64}$/

function push(data: number[]): ScriptChunk {
  const len = data.length
  // Minimal encoding: direct push up to 75 bytes, PUSHDATA1/2 beyond.
  if (len <= 75) return { op: len, data }
  if (len <= 0xff) return { op: OP.OP_PUSHDATA1, data }
  if (len <= 0xffff) return { op: OP.OP_PUSHDATA2, data }
  return { op: OP.OP_PUSHDATA4, data }
}

function multisig(first: number, subjectPub: PublicKey, controllerPub: PublicKey): ScriptChunk[] {
  return [
    { op: first },
    push(subjectPub.encode(true) as number[]),
    push(controllerPub.encode(true) as number[]),
    { op: OP.OP_2 },
    { op: OP.OP_CHECKMULTISIG },
    { op: OP.OP_RETURN },
    push(BSVDID),
    push(IDENTITY_CODE)
  ]
}

/** OP_2 <S> <C> OP_2 OP_CHECKMULTISIG OP_RETURN "BSVDID" <IDENTITY_CODE> OP_1 */
export function issuanceLockingScript(subjectPub: PublicKey, controllerPub: PublicKey): LockingScript {
  return new LockingScript([...multisig(OP.OP_2, subjectPub, controllerPub), { op: OP.OP_1 }])
}

/** OP_1 <S> <C> OP_2 OP_CHECKMULTISIG OP_RETURN "BSVDID" <IDENTITY_CODE> <utf8 json> */
export function documentLockingScript(
  subjectPub: PublicKey,
  controllerPub: PublicKey,
  documentJson: string
): LockingScript {
  return new LockingScript([
    ...multisig(OP.OP_1, subjectPub, controllerPub),
    push(Utils.toArray(documentJson, 'utf8'))
  ])
}

export function didFromTxid(txid: string): string {
  return `did:bsv:${txid}`
}

export function isValidDid(did: string): boolean {
  return DID_RE.test(did)
}
