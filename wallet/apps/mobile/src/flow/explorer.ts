import type { Chain } from '../config';

export const TESTNET_LABEL = 'Test network — not a production did:bsv';

export function txUrl(chain: Chain, txid: string): string {
  return `https://${chain === 'test' ? 'test.' : ''}whatsonchain.com/tx/${txid}`;
}
