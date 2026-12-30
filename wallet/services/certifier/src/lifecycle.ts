import { createHash, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export type Registry = { issuedPath: string; chain?: 'test' | 'main'; issuer: string }
type State = 'issued' | 'paused' | 'replacement-requested' | 'replaced' | 'revoked'
type Record = { owner: string; state: State }
const hash = (s: string) => createHash('sha256').update(s).digest('hex')
const states: State[] = ['issued', 'paused', 'replacement-requested', 'replaced', 'revoked']

function pathFor(r: Registry, serial: string) {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(serial)) throw new Error('Invalid serial')
  return join(r.issuedPath + '.status', hash(JSON.stringify([r.chain, r.issuer, serial])))
}

function read(path: string): Record | undefined {
  try {
    const row = JSON.parse(readFileSync(path, 'utf8'))
    if (typeof row?.owner !== 'string' || !/^[a-f0-9]{64}$/.test(row.owner) || !states.includes(row.state)) {
      throw new Error('Unreadable issuer status')
    }
    return row
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
  }
}

// Single issuer writer, as in issuance.ts. A reader sees the previous or complete next state.
// The offline operator command must run with that writer stopped.
function write(path: string, value: Record) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const tmp = path + '.' + randomUUID()
  const file = openSync(tmp, 'wx', 0o600)
  try {
    writeFileSync(file, JSON.stringify(value))
    fsyncSync(file)
  } finally { closeSync(file) }
  renameSync(tmp, path)
  for (const dir of [dirname(path), dirname(dirname(path))]) {
    const fd = openSync(dir, 'r')
    try { fsyncSync(fd) } finally { closeSync(fd) }
  }
}

export function registerIssued(r: Registry, serial: string, subject: string) {
  const path = pathFor(r, serial)
  const row = read(path)
  if (!row) write(path, { owner: hash(subject), state: 'issued' })
  else if (row.owner !== hash(subject) || row.state !== 'issued') throw new Error('Certificate unavailable')
}

// A compromised key may pause a card. It cannot undo a pause or appoint a successor.
export function certificateStatus(r: Registry, serial: string, subject: string, action: 'check' | 'pause' | 'replace') {
  const path = pathFor(r, serial)
  const row = read(path)
  if (!row || row.owner !== hash(subject)) return 'unknown'
  if (row.state === 'issued' || row.state === 'paused') {
    const state = action === 'replace' ? 'replacement-requested' : action === 'pause' ? 'paused' : row.state
    if (state !== row.state) write(path, { ...row, state })
    return state
  }
  return row.state
}

// Verifiers already holding the signed certificate may check its opaque serial.
// No other data, including the holder or follow-up request, is returned.
export function verifierStatus(r: Registry, serial: string) {
  const state = read(pathFor(r, serial))?.state
  return state === 'replacement-requested' ? 'paused' : state ?? 'unknown'
}

export function decideStatus(r: Registry, serial: string, decision: 'resume' | 'revoke' | 'replace', replacement?: string) {
  const path = pathFor(r, serial)
  const row = read(path)
  if (!row || row.state === 'replaced' || row.state === 'revoked') throw new Error('Unavailable')
  if (decision === 'replace') {
    const next = read(pathFor(r, replacement ?? ''))
    if (!next || next.state !== 'issued' || next.owner === row.owner) throw new Error('Check the new wallet')
  } else if (decision !== 'resume' && decision !== 'revoke') throw new Error('Invalid decision')
  write(path, { ...row, state: decision === 'resume' ? 'issued' : decision === 'replace' ? 'replaced' : 'revoked' })
}
