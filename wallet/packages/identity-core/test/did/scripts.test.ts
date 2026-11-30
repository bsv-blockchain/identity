import { describe, it, expect } from 'vitest'
import { OP, PrivateKey, Script, Utils } from '@bsv/sdk'
import { IDENTITY_CODE } from '../../src/did/constants'
import {
  issuanceLockingScript,
  documentLockingScript,
  isValidDid,
  didFromTxid
} from '../../src/did/scripts'

const S = PrivateKey.fromRandom().toPublicKey()
const C = PrivateKey.fromRandom().toPublicKey()
const BSVDID = Utils.toArray('BSVDID', 'utf8')

describe('did locking scripts', () => {
  it('issuance script chunks', () => {
    const chunks = issuanceLockingScript(S, C).chunks
    expect(chunks.slice(0, 6).map(c => c.op)).toEqual([
      OP.OP_2, 33, 33, OP.OP_2, OP.OP_CHECKMULTISIG, OP.OP_RETURN
    ])
    expect(chunks[1]!.data).toEqual(S.encode(true))
    expect(chunks[2]!.data).toEqual(C.encode(true))
    expect(chunks[6]!.data).toEqual(BSVDID)
    expect(chunks[7]!.data).toEqual(IDENTITY_CODE)
    expect(chunks[chunks.length - 1]!.op).toBe(OP.OP_1)
  })

  it('document script has json as final push and no kind indicator', () => {
    const json = '{"id":"did:bsv:x"}'
    const chunks = documentLockingScript(S, C, json).chunks
    expect(chunks.length).toBe(9)
    expect(chunks[0]!.op).toBe(OP.OP_1)
    expect(Utils.toUTF8(chunks[8]!.data!)).toBe(json)
  })

  it('minimal pushes', () => {
    for (const script of [
      issuanceLockingScript(S, C),
      documentLockingScript(S, C, '{"a":1}')
    ]) {
      expect(script.toHex()).toBe(Script.fromASM(script.toASM()).toHex())
    }
  })

  it('didFromTxid lowercases nothing and validates', () => {
    const hex = 'a'.repeat(64)
    expect(didFromTxid(hex)).toBe('did:bsv:' + hex)
    expect(isValidDid('did:bsv:' + hex)).toBe(true)
    expect(isValidDid('did:bsv:' + 'A'.repeat(64))).toBe(false)
    expect(isValidDid('did:bsv:' + 'a'.repeat(63))).toBe(false)
    expect(isValidDid('did:bsv:' + hex + '/path')).toBe(false)
  })
})
