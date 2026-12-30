import { beforeEach, describe, expect, it } from 'vitest';
import { clearFlow, getFlow, setFlow } from './useFlowStore';

beforeEach(() => clearFlow());

describe('flow store', () => {
  it('clears the chosen service, setup receipt and ID when the passport read changes', () => {
    setFlow({ service: { url: 'https://issuer.example', identityKey: 'key' }, sponsored: true,
      paymentKey: 'receipt', did: { did: 'id', issuanceTxid: 'first', documentTxid: 'second' } });
    setFlow({ read: null });
    expect(getFlow()).toMatchObject({ sponsored: null, did: null, paymentKey: undefined, service: undefined });
  });

  it('a face check result belongs to one read: a new read or a cleared read drops it', () => {
    setFlow({ faceCheck: { match: 'match', score: 0.6 } });
    setFlow({ sponsored: true });
    expect(getFlow().faceCheck).toEqual({ match: 'match', score: 0.6 });
    setFlow({ read: null, sponsored: null });
    expect(getFlow().faceCheck).toBeNull();
  });

  it('setting the read and the result together keeps the result', () => {
    setFlow({ read: null, faceCheck: { match: 'no-match', score: 0.1 } });
    expect(getFlow().faceCheck).toEqual({ match: 'no-match', score: 0.1 });
  });
});
