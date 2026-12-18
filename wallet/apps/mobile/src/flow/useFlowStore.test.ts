import { beforeEach, describe, expect, it } from 'vitest';
import { clearFlow, getFlow, setFlow } from './useFlowStore';

beforeEach(() => clearFlow());

describe('flow store', () => {
  it('a face check result belongs to one read: a new read or a cleared read drops it', () => {
    setFlow({ faceCheck: { match: 'match', score: 0.6 } });
    setFlow({ sponsored: true });
    expect(getFlow().faceCheck).toEqual({ match: 'match', score: 0.6 });
    setFlow({ read: null, sponsored: null });
    expect(getFlow().faceCheck).toBeNull();
  });

  it("the AA binding belongs to its read too: a new read without one drops it", () => {
    const binding = { scheme: 'assert-aa-v1' as const, identityKey: '02' + 'ab'.repeat(32), timestamp: '2026-12-18T10:15:00.000Z' };
    setFlow({ read: null, aaBinding: binding });
    expect(getFlow().aaBinding).toEqual(binding);
    setFlow({ sponsored: true });
    expect(getFlow().aaBinding).toEqual(binding);
    setFlow({ read: null, sponsored: null });
    expect(getFlow().aaBinding).toBeNull();
  });

  it('setting the read and the result together keeps the result', () => {
    setFlow({ read: null, faceCheck: { match: 'no-match', score: 0.1 } });
    expect(getFlow().faceCheck).toEqual({ match: 'no-match', score: 0.1 });
  });
});
