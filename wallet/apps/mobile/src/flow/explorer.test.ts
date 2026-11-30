import { describe, expect, it } from 'vitest';
import { TESTNET_LABEL, txUrl } from './explorer';

const TXID = 'ab'.repeat(32);

describe('txUrl', () => {
  it('links testnet transactions to test.whatsonchain.com', () => {
    expect(txUrl('test', TXID)).toBe(`https://test.whatsonchain.com/tx/${TXID}`);
  });

  it('links mainnet transactions to whatsonchain.com', () => {
    expect(txUrl('main', TXID)).toBe(`https://whatsonchain.com/tx/${TXID}`);
  });

  it('labels testnet DIDs as not production', () => {
    expect(TESTNET_LABEL).toBe('Test network — not a production did:bsv');
  });
});
