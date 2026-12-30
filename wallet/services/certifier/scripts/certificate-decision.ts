// Offline only. Read the operator's reviewed decision from stdin so identifiers stay out of shell history.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { decideStatus } from '../src/lifecycle'

try {
  const { chain, issuer, serial, decision, replacement, verified } = JSON.parse(readFileSync(0, 'utf8'))
  if (verified !== true || !['main', 'test'].includes(chain) || !/^0[23][a-f0-9]{64}$/.test(issuer) ||
      typeof serial !== 'string' || (decision === 'replace' && typeof replacement !== 'string')) throw new Error()
  decideStatus({ chain, issuer, issuedPath: resolve('data/issued.jsonl') }, serial, decision, replacement)
  console.log('Issuer status updated.')
} catch {
  console.error('Decision not confirmed. Check the registry and reviewed request.')
  process.exitCode = 1
}
