import { Hash, Random, Utils } from '@bsv/sdk';
import type { Chain } from '../config';

export const COMPARISON_MS = 120_000;

// A temporary comparison with a trusted phone in your hand. Anyone who
// knows a public identity can construct this. Never use it to authorize.
function digest(prefix: string, identity: string) {
  return Utils.toHex(Hash.sha256(Utils.toArray(prefix + '/' + identity, 'utf8')));
}

export function comparisonCode(identity: string, network: Chain, now = Date.now()) {
  const prefix = ['assert-compare-v1', network, now + COMPARISON_MS, Utils.toHex(Random(16))].join('/');
  return prefix + '/' + digest(prefix, identity);
}

export function compareCode(raw: string, identity: string, network: Chain, now = Date.now()) {
  const match = /^assert-compare-v1\/(test|main)\/(\d{13})\/([0-9a-f]{32})\/([0-9a-f]{64})$/.exec(raw);
  if (!match || match[0] !== raw) return 'invalid';
  const remaining = Number(match[2]) - now;
  if (remaining <= 0 || remaining > COMPARISON_MS) return 'expired';
  if (match[1] !== network) return 'network';
  return digest(raw.slice(0, -65), identity) === match[4] ? 'match' : 'different';
}
