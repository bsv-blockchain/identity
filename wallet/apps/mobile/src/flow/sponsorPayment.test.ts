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

const { holdSponsorPayment, isInsufficientFunds, settleSponsorPayment } = await import('./sponsorPayment');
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

beforeEach(() => h.store.clear());

describe('sponsor payment hand-off', () => {
  it('persists only the payment fields', async () => {
    await holdSponsorPayment({ ...PAYMENT, extra: 'x' } as SponsorPayment);
    expect(JSON.parse(h.store.get(KEY)!)).toEqual(PAYMENT);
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
