import type { InternalizeActionArgs, WalletInterface } from '@bsv/sdk';
import type { SponsorPayment } from 'identity-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ store: new Map<string, string>() }));

vi.mock('expo-secure-store', () => ({
  WHEN_PASSCODE_SET_THIS_DEVICE_ONLY: 'passcode',
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afu',
  getItemAsync: vi.fn(async (k: string) => h.store.get(k) ?? null),
  setItemAsync: vi.fn(async (k: string, v: string) => {
    h.store.set(k, v);
  }),
  deleteItemAsync: vi.fn(async (k: string) => {
    h.store.delete(k);
  }),
}));

const {
  __newSessionForTests: newSession,
  holdSponsorPayment,
  isInsufficientFunds,
  settlePendingQuietly,
  settleSponsorPayment,
  takeDroppedNotice,
} = await import('./sponsorPayment');
const { createDidAfterSettle, verifyStep } = await import('./steps');
const KEY = 'assert.pendingSponsorPayment';

const PAYMENT: SponsorPayment = {
  tx: [1, 2, 3],
  derivationPrefix: 'cHJl',
  derivationSuffix: 'c3Vm',
  senderIdentityKey: '02' + '11'.repeat(32),
  outputIndex: 0,
};

function wallet(impl: () => Promise<unknown> = async () => ({ accepted: true })) {
  const internalizeAction = vi.fn(async (_a: InternalizeActionArgs) => impl());
  return { w: { internalizeAction } as unknown as WalletInterface, internalizeAction };
}

beforeEach(() => {
  h.store.clear();
  takeDroppedNotice();
  newSession();
});

const failing = () =>
  wallet(async () => {
    throw new Error('derived for another identity key');
  });

describe('sponsor payment hand-off', () => {
  it('persists only the payment fields', async () => {
    await holdSponsorPayment({ ...PAYMENT, extra: 'x' } as SponsorPayment);
    expect(JSON.parse(h.store.get(KEY)!)).toEqual({ ...PAYMENT, attempts: 0 });
  });

  it('a payment persisted before a kill is internalized and cleared on the next entry', async () => {
    await holdSponsorPayment(PAYMENT);
    // app killed here; fresh wallet on relaunch
    const { w, internalizeAction } = wallet();
    await settleSponsorPayment(w);
    expect(internalizeAction).toHaveBeenCalledTimes(1);
    expect(internalizeAction.mock.calls[0]![0]).toMatchObject({ tx: PAYMENT.tx, description: 'DID sponsorship' });
    expect(h.store.has(KEY)).toBe(false);
  });

  it('keeps the payment when internalizing fails', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w } = wallet(async () => {
      throw new Error('storage offline');
    });
    await expect(settleSponsorPayment(w)).rejects.toThrow('storage offline');
    expect(h.store.has(KEY)).toBe(true);
  });

  it('clears the payment after a successful internalize', async () => {
    await holdSponsorPayment(PAYMENT);
    await settleSponsorPayment(wallet().w);
    expect(h.store.has(KEY)).toBe(false);
  });

  it('treats an already-internalized output as success', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w } = wallet(async () => {
      throw new Error('output 0 has already been internalized');
    });
    await settleSponsorPayment(w);
    expect(h.store.has(KEY)).toBe(false);
  });

  it('does nothing when no payment is pending', async () => {
    const { w, internalizeAction } = wallet();
    await settleSponsorPayment(w);
    expect(internalizeAction).not.toHaveBeenCalled();
  });

  it('two concurrent entries (double effect run) internalize once', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w, internalizeAction } = wallet();
    await Promise.all([settleSponsorPayment(w), settleSponsorPayment(w)]);
    expect(internalizeAction).toHaveBeenCalledTimes(1);
  });
});

describe('isInsufficientFunds', () => {
  it('recognises the wallet-toolbox error by name or message', () => {
    expect(isInsufficientFunds(Object.assign(new Error('x'), { name: 'WERR_INSUFFICIENT_FUNDS' }))).toBe(true);
    expect(isInsufficientFunds(new Error('Insufficient funds in the available inputs to cover the cost'))).toBe(true);
    expect(isInsufficientFunds(new Error('broadcast failed'))).toBe(false);
    expect(isInsufficientFunds(null)).toBe(false);
  });
});

describe('poisoned pending records', () => {
  it.each([
    ['not JSON', '{oops'],
    ['missing fields', JSON.stringify({ tx: [1], outputIndex: 0 })],
    ['tx not bytes', JSON.stringify({ ...PAYMENT, tx: 'abc' })],
  ])('a corrupt record (%s) is deleted without internalizing', async (_n, raw) => {
    h.store.set(KEY, raw);
    const { w, internalizeAction } = wallet();
    await settleSponsorPayment(w);
    expect(internalizeAction).not.toHaveBeenCalled();
    expect(h.store.has(KEY)).toBe(false);
  });

  it('counts one failed attempt per app session and drops the record after 3 sessions, raising the notice once', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w } = failing();
    for (let i = 1; i <= 2; i++) {
      if (i > 1) newSession();
      await expect(settleSponsorPayment(w)).rejects.toThrow();
      expect(JSON.parse(h.store.get(KEY)!).attempts).toBe(i);
      expect(takeDroppedNotice()).toBe(false);
    }
    newSession();
    await expect(settleSponsorPayment(w)).rejects.toThrow();
    expect(h.store.has(KEY)).toBe(false);
    expect(takeDroppedNotice()).toBe(true);
    expect(takeDroppedNotice()).toBe(false);
  });

  it('five failed settles in one session count one attempt and keep the record', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w } = failing();
    for (let i = 0; i < 5; i++) await settlePendingQuietly(w);
    expect(JSON.parse(h.store.get(KEY)!).attempts).toBe(1);
    expect(takeDroppedNotice()).toBe(false);
  });

  it('holding a new payment over a pending one raises the notice', async () => {
    await holdSponsorPayment(PAYMENT);
    await settlePendingQuietly(failing().w);
    expect(takeDroppedNotice()).toBe(false);
    await holdSponsorPayment({ ...PAYMENT, derivationSuffix: 'bmV3' });
    expect(takeDroppedNotice()).toBe(true);
    expect(JSON.parse(h.store.get(KEY)!).derivationSuffix).toBe('bmV3');
  });

  it('holding over a corrupt record or nothing raises no notice', async () => {
    h.store.set(KEY, '{oops');
    await holdSponsorPayment(PAYMENT);
    await holdSponsorPayment(PAYMENT); // second hold: replaces a pending record (notice)
    expect(takeDroppedNotice()).toBe(true);
    h.store.clear();
    h.store.set(KEY, '{oops');
    await holdSponsorPayment(PAYMENT);
    expect(takeDroppedNotice()).toBe(false);
  });

  it('settlePendingQuietly never throws', async () => {
    await holdSponsorPayment(PAYMENT);
    await expect(settlePendingQuietly(failing().w)).resolves.toBeUndefined();
  });
});

describe('createDidAfterSettle (did screen)', () => {
  it('still calls createDid when settling the pending payment fails', async () => {
    await holdSponsorPayment(PAYMENT);
    const create = vi.fn(async () => 'did');
    await expect(createDidAfterSettle(failing().w, create)).resolves.toBe('did');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('still calls createDid after deleting a corrupt record', async () => {
    h.store.set(KEY, '{oops');
    const create = vi.fn(async () => 'did');
    await createDidAfterSettle(wallet().w, create);
    expect(create).toHaveBeenCalledTimes(1);
    expect(h.store.has(KEY)).toBe(false);
  });
});

describe('verifyStep (verifying screen)', () => {
  const ok = (payment: SponsorPayment | null) => vi.fn(async () => ({ ok: true as const, payment }));

  it('settles the payment from this verify before reporting success', async () => {
    const { w, internalizeAction } = wallet();
    const onVerified = vi.fn();
    const r = await verifyStep(w, { sponsored: null, verify: ok(PAYMENT), onVerified });
    expect(r).toEqual({ ok: true });
    expect(onVerified).toHaveBeenCalledWith(true);
    expect(internalizeAction).toHaveBeenCalledTimes(1);
    expect(h.store.has(KEY)).toBe(false);
  });

  it('does not report success while the fresh payment is not in the wallet', async () => {
    const onVerified = vi.fn();
    await expect(verifyStep(failing().w, { sponsored: null, verify: ok(PAYMENT), onVerified })).rejects.toThrow();
    expect(onVerified).toHaveBeenCalledWith(true); // a retry settles without verifying again
    expect(h.store.has(KEY)).toBe(true);
  });

  it('a retry after a verified sponsorship only settles', async () => {
    await holdSponsorPayment(PAYMENT);
    const verify = ok(PAYMENT);
    const { w, internalizeAction } = wallet();
    await verifyStep(w, { sponsored: true, verify, onVerified: vi.fn() });
    expect(verify).not.toHaveBeenCalled();
    expect(internalizeAction).toHaveBeenCalledTimes(1);
  });

  it('an unsettleable old record does not block a fresh verify', async () => {
    await holdSponsorPayment(PAYMENT);
    const verify = ok(null);
    const onVerified = vi.fn();
    const r = await verifyStep(failing().w, { sponsored: null, verify, onVerified });
    expect(r).toEqual({ ok: true });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(onVerified).toHaveBeenCalledWith(false);
  });

  it('passes a rejection through without settling', async () => {
    const { w } = wallet();
    const r = await verifyStep(w, {
      sponsored: null,
      verify: vi.fn(async () => ({ ok: false as const, reason: 'document-expired' })),
      onVerified: vi.fn(),
    });
    expect(r).toEqual({ ok: false, reason: 'document-expired' });
  });
});
