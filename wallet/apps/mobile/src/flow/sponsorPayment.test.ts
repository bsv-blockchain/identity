import { LockingScript, PrivateKey, Transaction, UnlockingScript, type InternalizeActionArgs, type WalletInterface } from '@bsv/sdk';
import type { SponsorPayment } from 'identity-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ store: new Map<string, string>() }));

// The pending payment lives in the key vault; this keeps it in the same map, under its old key.
vi.mock('../platform/keyVault', () => {
  const key = (n: string) => (n === 'pendingSponsor' ? 'assert.pendingSponsorPayment' : n);
  return {
    sealedGet: vi.fn(async (n: string) => h.store.get(key(n)) ?? null),
    sealedSet: vi.fn(async (n: string, v: string) => {
      h.store.set(key(n), v);
    }),
    sealedDelete: vi.fn(async (n: string) => {
      h.store.delete(key(n));
    }),
  };
});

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
} = await import('./sponsorPayment');
const { certificateStep, didFailure, verifyStep } = await import('./steps');
const { CERT_CONNECTION, CERT_REFUSED, NO_FUNDS } = await import('./steps');
const { CertifierUnreachable } = await import('identity-core');
const { checkSetup } = await import('./setupCheck');
const { createCoveredDid } = await import('./setupFunding');
const KEY = 'assert.pendingSponsorPayment';

function fixtureTx(satoshis: number) {
  const tx = new Transaction();
  tx.addOutput({ lockingScript: LockingScript.fromHex('51'), satoshis });
  return tx.toAtomicBEEF();
}

const PAYMENT: SponsorPayment = {
  tx: fixtureTx(1000),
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
  newSession();
});

const failing = () =>
  wallet(async () => {
    throw new Error('derived for another identity key');
  });

describe('sponsor payment hand-off', () => {
  it('persists only the payment fields', async () => {
    await holdSponsorPayment({ ...PAYMENT, extra: 'x' } as SponsorPayment);
    expect(JSON.parse(h.store.get(KEY)!)).toEqual({ ...PAYMENT, attempts: 0, network: 'test' });
  });

  it('keeps a different network’s sponsor record without attempting settlement', async () => {
    h.store.set(KEY, JSON.stringify({ ...PAYMENT, network: 'main' }));
    const { w, internalizeAction } = wallet();
    await expect(settleSponsorPayment(w)).rejects.toThrow('network');
    expect(internalizeAction).not.toHaveBeenCalled();
    expect(h.store.has(KEY)).toBe(true);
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

  it('requires an acknowledged merge even if an error mentions a duplicate', async () => {
    const key = await holdSponsorPayment(PAYMENT);
    const { w } = wallet(async () => { throw new Error('output 0 has already been internalized'); });
    await expect(settleSponsorPayment(w, key)).rejects.toThrow('already been internalized');
    expect(h.store.has(KEY)).toBe(true);
    await settleSponsorPayment(wallet(async () => ({ accepted: true, isMerge: true })).w, key);
    expect(h.store.has(KEY)).toBe(false);
  });

  it('does nothing when no payment is pending', async () => {
    const { w, internalizeAction } = wallet();
    await settleSponsorPayment(w);
    expect(internalizeAction).not.toHaveBeenCalled();
  });

  it('acknowledges only the payment that finished when a new one arrives mid-settlement', async () => {
    await holdSponsorPayment(PAYMENT);
    let release!: () => void;
    const waiting = new Promise<void>(resolve => { release = resolve; });
    const first = wallet(async () => { await waiting; return { accepted: true }; });
    const earlier = settleSponsorPayment(first.w);
    await vi.waitFor(() => expect(first.internalizeAction).toHaveBeenCalledOnce());
    await holdSponsorPayment({ ...PAYMENT, tx: fixtureTx(1001) });
    const second = failing();
    const later = settleSponsorPayment(second.w);
    await vi.waitFor(() => expect(second.internalizeAction).toHaveBeenCalledOnce());
    release();
    await earlier;
    await expect(later).rejects.toThrow();
    expect(second.internalizeAction.mock.calls[0]![0].tx).toEqual(fixtureTx(1001));
    expect(JSON.parse(h.store.get(KEY)!)).toMatchObject({ tx: fixtureTx(1001), attempts: 1 });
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

  it('counts one failed attempt per app session and pauses automatic retries after three sessions', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w } = failing();
    for (let i = 1; i <= 2; i++) {
      if (i > 1) newSession();
      await expect(settleSponsorPayment(w)).rejects.toThrow();
      expect(JSON.parse(h.store.get(KEY)!).attempts).toBe(i);
    }
    newSession();
    await expect(settleSponsorPayment(w)).rejects.toThrow();
    expect(JSON.parse(h.store.get(KEY)!).attempts).toBe(3);
    newSession();
    const retry = wallet();
    await settlePendingQuietly(retry.w);
    expect(retry.internalizeAction).not.toHaveBeenCalled();
    await settleSponsorPayment(retry.w);
    expect(retry.internalizeAction).toHaveBeenCalledTimes(1);
    expect(h.store.has(KEY)).toBe(false);
  });

  it('five failed settles in one session count one attempt and keep the record', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w } = failing();
    for (let i = 0; i < 5; i++) await settlePendingQuietly(w);
    expect(JSON.parse(h.store.get(KEY)!).attempts).toBe(1);
  });

  it('keeps the existing payment and its retry count when another arrives', async () => {
    await holdSponsorPayment(PAYMENT);
    await settlePendingQuietly(failing().w);
    await holdSponsorPayment({ ...PAYMENT, derivationSuffix: 'bmV3' });
    expect(JSON.parse(h.store.get(KEY)!)).toMatchObject([
      { derivationSuffix: PAYMENT.derivationSuffix, attempts: 1 },
      { derivationSuffix: 'bmV3', attempts: 0 },
    ]);
  });

  it('holding over a corrupt record or nothing raises no notice', async () => {
    h.store.set(KEY, '{oops');
    await holdSponsorPayment(PAYMENT);
    await holdSponsorPayment(PAYMENT);
    expect(JSON.parse(h.store.get(KEY)!)).toMatchObject(PAYMENT);
    h.store.clear();
    h.store.set(KEY, '{oops');
    await holdSponsorPayment(PAYMENT);
  });

  it('settlePendingQuietly never throws', async () => {
    await holdSponsorPayment(PAYMENT);
    await expect(settlePendingQuietly(failing().w)).resolves.toBeUndefined();
  });
});

describe('verifyStep (verifying screen)', () => {
  const ok = (payment: SponsorPayment | null) => vi.fn(async () => ({ ok: true as const, payment }));

  it('fails before sending with another network’s queue', async () => {
    h.store.set(KEY, JSON.stringify({ ...PAYMENT, network: 'main' }));
    const verify = ok(PAYMENT);
    await expect(verifyStep(wallet().w, { sponsored: null, verify, onVerified: vi.fn() })).rejects.toThrow('network');
    expect(verify).not.toHaveBeenCalled();
  });

  it('requests the receipt again after a silent local write failure', async () => {
    const { sealedSet } = await import('../platform/keyVault');
    vi.mocked(sealedSet).mockResolvedValueOnce(undefined);
    const { w, internalizeAction } = wallet();
    const verify = ok(PAYMENT);
    const onVerified = vi.fn();
    const attempt = () => verifyStep(w, { sponsored: null, verify, onVerified });
    await expect(attempt()).rejects.toMatchObject({ name: 'SponsorSaveFailed' });
    expect(onVerified).not.toHaveBeenCalled();
    expect(internalizeAction).not.toHaveBeenCalled();
    await expect(attempt()).resolves.toEqual({ ok: true });
    expect(verify).toHaveBeenCalledTimes(2);
    expect(internalizeAction).toHaveBeenCalledOnce();
  });

  it('rejects a malformed remittance before reporting sponsorship', async () => {
    const onVerified = vi.fn();
    await expect(verifyStep(wallet().w, { sponsored: null, verify: ok({ ...PAYMENT, tx: [] }), onVerified }))
      .rejects.toMatchObject({ name: 'SponsorSaveFailed' });
    expect(onVerified).not.toHaveBeenCalled();
  });

  it('checks the actual transaction output before holding it', async () => {
    await expect(holdSponsorPayment({ ...PAYMENT, outputIndex: 1 })).rejects.toThrow();
    await expect(holdSponsorPayment({ ...PAYMENT, tx: [1, 2, 3] })).rejects.toThrow();
    expect(h.store.size).toBe(0);
  });

  it('retains the payment until the wallet acknowledges it', async () => {
    await holdSponsorPayment(PAYMENT);
    await expect(settleSponsorPayment(wallet(async () => ({ accepted: false })).w)).rejects.toThrow();
    expect(h.store.has(KEY)).toBe(true);
  });

  it('keeps an older failure independent of the current payment', async () => {
    await holdSponsorPayment(PAYMENT);
    const { w, internalizeAction } = wallet();
    internalizeAction.mockRejectedValueOnce(new Error('old'));
    const verify = ok({ ...PAYMENT, tx: fixtureTx(1001) });
    expect(await verifyStep(w, { sponsored: null, verify, onVerified: vi.fn() })).toEqual({ ok: true });
    expect(internalizeAction).toHaveBeenCalledTimes(2);
    expect(JSON.parse(h.store.get(KEY)!)).toMatchObject({ ...PAYMENT, attempts: 1 });
  });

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
    expect(onVerified).not.toHaveBeenCalled();
    expect(h.store.has(KEY)).toBe(true);
  });

  it('requires actual acceptance after losing a rejected receipt', async () => {
    const paymentKey = await holdSponsorPayment(PAYMENT);
    await expect(settleSponsorPayment(failing().w, paymentKey)).rejects.toThrow();
    h.store.clear();
    const { w, internalizeAction } = wallet();
    const opts = { sponsored: true, paymentKey, onVerified: vi.fn() };
    for (const payment of [null, { ...PAYMENT, tx: fixtureTx(1001) }]) {
      await expect(verifyStep(w, { ...opts, verify: ok(payment) })).rejects.toMatchObject({ name: 'SponsorPending' });
    }
    await expect(verifyStep(w, { ...opts, verify: ok(PAYMENT) })).resolves.toEqual({ ok: true });
    expect(internalizeAction).toHaveBeenCalledOnce();
    await verifyStep(w, { ...opts, verify: vi.fn() });
    expect(internalizeAction).toHaveBeenCalledOnce();
  });

  it('keeps the payment key for retry without enabling the DID screen before settlement', async () => {
    const verify = ok(PAYMENT);
    const onVerified = vi.fn();
    const onPayment = vi.fn();
    await expect(verifyStep(failing().w, { sponsored: null, verify, onVerified, onPayment })).rejects.toThrow();
    expect(onVerified).not.toHaveBeenCalled();
    await verifyStep(wallet().w, { sponsored: null, paymentKey: onPayment.mock.calls[0]![0], verify, onVerified });
    expect(verify).toHaveBeenCalledOnce();
    expect(onVerified).toHaveBeenCalledWith(true);
  });

  it('keeps an uncertain sponsor reservation distinct from a decision not to sponsor', async () => {
    const onVerified = vi.fn();
    const verify = async () => ({ ok: true as const, payment: null, paymentPending: true as const });
    await expect(verifyStep(wallet().w, { sponsored: null, verify, onVerified })).rejects.toMatchObject({ name: 'SponsorPending' });
    expect(onVerified).not.toHaveBeenCalled();
  });

  it('bounds a blocked queue without releasing its wallet or starting verification', async () => {
    const { sealedDelete } = await import('../platform/keyVault');
    const { resetSponsorSession } = await import('./sponsorPayment');
    const { w } = wallet();
    await holdSponsorPayment(PAYMENT);
    let release!: () => void;
    vi.useFakeTimers();
    try {
      vi.mocked(sealedDelete).mockImplementationOnce(() => new Promise<void>(resolve => {
        release = () => { h.store.delete(KEY); resolve(); };
      }));
      const old = settlePendingQuietly(w);
      await vi.advanceTimersByTimeAsync(2000);
      await old;
      const verify = ok(null);
      const next = expect(verifyStep(w, { sponsored: null, verify, onVerified: vi.fn() }))
        .rejects.toMatchObject({ name: 'SponsorStoragePending' });
      await vi.advanceTimersByTimeAsync(6000);
      await next;
      expect(verify).not.toHaveBeenCalled();
      expect(resetSponsorSession).toThrow();
      release();
      await settleSponsorPayment(w);
      expect(resetSponsorSession).not.toThrow();
    } finally { release?.(); vi.useRealTimers(); }
  });

  it('bounds waiting for old work while keeping its wallet pinned', async () => {
    vi.useFakeTimers();
    let release!: () => void;
    try {
      await holdSponsorPayment(PAYMENT);
      const old = new Promise<void>(resolve => { release = resolve; });
      const { w } = wallet(async () => { await old; return { accepted: true }; });
      const result = verifyStep(w, { sponsored: null, verify: ok(null), onVerified: vi.fn() });
      await vi.advanceTimersByTimeAsync(1600);
      expect(await result).toEqual({ ok: true });
      const { resetSponsorSession } = await import('./sponsorPayment');
      expect(resetSponsorSession).toThrow();
      release();
      await settleSponsorPayment(w);
      expect(resetSponsorSession).not.toThrow();
    } finally { release(); vi.useRealTimers(); }
  });

  it('a retry after a verified sponsorship only settles', async () => {
    const paymentKey = await holdSponsorPayment(PAYMENT);
    const verify = ok(PAYMENT);
    const { w, internalizeAction } = wallet();
    await verifyStep(w, { sponsored: true, paymentKey, verify, onVerified: vi.fn() });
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

describe('certificateStep (certificate screen)', () => {
  const ok = (payment: SponsorPayment | null) => vi.fn(async () => ({ ok: true as const, payment }));

  it('lets a freshly verified holder use an existing ID while sponsorship is pending', async () => {
    const verify = async () => ({ ok: true as const, payment: null, paymentPending: true as const });
    const acquire = vi.fn(async () => 'serial');
    expect(await certificateStep(wallet().w, { retry: true, verify, acquire })).toEqual({ ok: true, serial: 'serial' });
    expect(acquire).toHaveBeenCalledOnce();
  });

  it('a first attempt acquires without verifying again', async () => {
    const verify = ok(null);
    const acquire = vi.fn(async () => 'serial');
    const r = await certificateStep(wallet().w, { retry: false, verify, acquire });
    expect(r).toEqual({ ok: true, serial: 'serial' });
    expect(verify).not.toHaveBeenCalled();
  });

  it('a retry whose verify returns a payment settles it before acquiring', async () => {
    const { w, internalizeAction } = wallet();
    const acquire = vi.fn(async () => 'serial');
    const r = await certificateStep(w, { retry: true, verify: ok(PAYMENT), acquire });
    expect(r).toEqual({ ok: true, serial: 'serial' });
    expect(internalizeAction).toHaveBeenCalledTimes(1);
    expect(internalizeAction.mock.calls[0]![0]).toMatchObject({ tx: PAYMENT.tx });
    expect(h.store.has(KEY)).toBe(false);
  });

  it('a retry whose payment will not settle keeps it held and still acquires', async () => {
    const acquire = vi.fn(async () => 'serial');
    const r = await certificateStep(failing().w, { retry: true, verify: ok(PAYMENT), acquire });
    expect(r).toEqual({ ok: true, serial: 'serial' });
    expect(JSON.parse(h.store.get(KEY)!)).toMatchObject({ derivationSuffix: PAYMENT.derivationSuffix });
  });

  it('a rejected retry verify shows its own message and does not acquire', async () => {
    const acquire = vi.fn(async () => 'serial');
    const r = await certificateStep(wallet().w, {
      retry: true,
      verify: vi.fn(async () => ({ ok: false as const, reason: 'claims-mismatch' })),
      acquire,
    });
    expect(r).toEqual({ ok: false, title: "The details we read didn't match your passport" });
    expect(acquire).not.toHaveBeenCalled();
  });

  it('an unreachable certifier on retry says so', async () => {
    const r = await certificateStep(wallet().w, {
      retry: true,
      verify: vi.fn(async () => {
        throw new CertifierUnreachable();
      }),
      acquire: vi.fn(async () => 'serial'),
    });
    expect(r).toEqual({ ok: false, title: "We couldn't reach the verification service" });
  });

  it('a certifier refusal at signing (422, no certificate) is not reported as a connection problem', async () => {
    const r = await certificateStep(wallet().w, {
      retry: true,
      verify: ok(null),
      acquire: vi.fn(async () => {
        throw new Error('No certificate received from certifier!');
      }),
    });
    expect(r).toEqual({ ok: false, title: CERT_REFUSED });
  });

  it('any other acquire failure asks to check the connection', async () => {
    const r = await certificateStep(wallet().w, {
      retry: false,
      verify: ok(null),
      acquire: vi.fn(async () => {
        throw new Error('Network request failed');
      }),
    });
    expect(r).toEqual({ ok: false, title: CERT_CONNECTION });
  });
});

describe('didFailure (did screen)', () => {
  const noFunds = Object.assign(new Error('x'), { name: 'WERR_INSUFFICIENT_FUNDS' });

  it('no funds and no pending sponsorship: neutral copy, no retry', async () => {
    expect(await didFailure(noFunds, false)).toEqual({ title: NO_FUNDS, retry: false });
  });

  it('no funds while a sponsorship is still pending in the keychain: retry allowed', async () => {
    await holdSponsorPayment(PAYMENT);
    expect(await didFailure(noFunds, false)).toEqual({ title: NO_FUNDS, retry: true });
  });

  it('a corrupt pending record does not count as pending', async () => {
    h.store.set(KEY, '{oops');
    expect((await didFailure(noFunds, false)).retry).toBe(false);
  });

  it('other failures can always be retried', async () => {
    expect((await didFailure(new Error('broadcast failed'), false)).retry).toBe(true);
    expect((await didFailure(noFunds, true)).retry).toBe(true);
  });

  it('the no-funds copy does not claim the sponsorship was used', () => {
    expect(NO_FUNDS).not.toMatch(/already used/i);
  });
});

describe('digital ID setup', () => {
  const options = {
    issuerKey: PAYMENT.senderIdentityKey,
    verify: async () => ({ ok: true as const, payment: PAYMENT }),
    load: async () => null,
    onPayment: vi.fn(),
  };
  const existing = { stage: 'done' as const, did: 'did:bsv:existing', issuanceTxid: 'first', documentTxid: 'second' };

  it('distinguishes no coverage from a delay and never uses an unrelated balance', async () => {
    const { w } = wallet();
    await holdSponsorPayment({ ...PAYMENT, tx: fixtureTx(2000) });
    await expect(checkSetup(w, { ...options, verify: async () => ({ ok: true, payment: null }) }))
      .resolves.toEqual({ kind: 'unavailable' });
    await expect(checkSetup(w, { ...options, verify: async () => ({
      ok: true, payment: null, paymentPending: true, requestId: 'ticket',
    }) })).resolves.toEqual({ kind: 'pending', requestId: 'ticket' });
  });

  it('only offers a saved ID after successful verification', async () => {
    const opts = { ...options, load: async () => existing };
    await expect(checkSetup(wallet().w, { ...opts, verify: async () => ({ ok: true, payment: null, paymentPending: true }) }))
      .resolves.toEqual({ kind: 'existing', did: existing });
    await expect(checkSetup(wallet().w, { ...opts, verify: async () => ({ ok: false, reason: 'signature-invalid' }) }))
      .resolves.toMatchObject({ kind: 'failed' });
    await expect(checkSetup(wallet().w, { ...opts, verify: async () => ({ ok: false, reason: 'setup-expired' }) }))
      .resolves.toEqual({ kind: 'expired' });
  });

  it('stops on an unexpected sender or uncertain local history', async () => {
    const { w, internalizeAction } = wallet();
    await expect(checkSetup(w, { ...options, issuerKey: 'other' })).resolves.toEqual({ kind: 'interrupted' });
    expect(internalizeAction).not.toHaveBeenCalled();
    await expect(checkSetup(w, { ...options, load: async () => { throw Error(); } })).resolves.toEqual({ kind: 'history' });
  });

  it('retries local acceptance without uploading again and requires consent if the receipt disappears', async () => {
    const verify = vi.fn(options.verify);
    const onPayment = vi.fn();
    await expect(checkSetup(failing().w, { ...options, verify, onPayment })).resolves.toEqual({ kind: 'interrupted' });
    const paymentKey = onPayment.mock.calls[0]![0];
    const retry = { ...options, paymentKey, verify };
    await expect(checkSetup(wallet().w, retry)).resolves.toEqual({ kind: 'covered', paymentKey });
    newSession();
    await expect(checkSetup(wallet().w, retry)).resolves.toEqual({ kind: 'missing' });
    expect(verify).toHaveBeenCalledOnce();
    await expect(checkSetup(wallet().w, { ...retry, resend: true })).resolves.toEqual({ kind: 'covered', paymentKey });
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it('never sends a second passport automatically if the new receipt vanishes before acceptance', async () => {
    const verify = vi.fn(options.verify);
    const result = await checkSetup(wallet().w, { ...options, verify, onPayment: () => h.store.clear() });
    expect(result.kind).toBe('missing');
    expect(verify).toHaveBeenCalledOnce();
  });

  it('does not apply an accepted receipt at a different service', async () => {
    const { w } = wallet();
    const paymentKey = await holdSponsorPayment(PAYMENT);
    await settleSponsorPayment(w, paymentKey);
    await expect(checkSetup(w, { ...options, paymentKey, issuerKey: 'other' })).resolves.toEqual({ kind: 'unavailable' });
  });

  it('will not start creation with an unaccepted or previous-session receipt', async () => {
    const { w } = wallet();
    const paymentKey = await holdSponsorPayment(PAYMENT);
    const storage = { withSetupFunding: vi.fn(), getRawTxOfKnownValidTransaction: vi.fn() };
    const attempt = () => createCoveredDid(w, { load: options.load, save: vi.fn() }, storage, { sponsored: true, paymentKey });
    await expect(attempt()).rejects.toMatchObject({ name: 'SetupNotCovered' });
    await settleSponsorPayment(w, paymentKey);
    newSession();
    await expect(attempt()).rejects.toMatchObject({ name: 'SetupNotCovered' });
    expect(storage.withSetupFunding).not.toHaveBeenCalled();
  });

  it.each(['first', 'second', 'neither'])('checks both signed actions before resuming with personal funds in %s', async mixed => {
    const { w } = wallet();
    const paymentKey = await holdSponsorPayment(PAYMENT);
    await settleSponsorPayment(w, paymentKey);
    const receipt = Transaction.fromAtomicBEEF(PAYMENT.tx);
    const personal = Transaction.fromAtomicBEEF(fixtureTx(4000));
    const issuance = new Transaction();
    const document = new Transaction();
    const add = (tx: Transaction, sourceTransaction: Transaction, sourceOutputIndex = 0) =>
      tx.addInput({ sourceTransaction, sourceOutputIndex, unlockingScript: new UnlockingScript() });
    add(issuance, receipt);
    if (mixed === 'first') add(issuance, personal);
    for (const satoshis of [1, 900]) issuance.addOutput({ lockingScript: LockingScript.fromHex('51'), satoshis });
    add(document, issuance);
    add(document, mixed === 'second' ? personal : issuance, mixed === 'second' ? 0 : 1);
    document.addOutput({ lockingScript: LockingScript.fromHex('51'), satoshis: 1 });
    const issuanceTxid = issuance.id('hex');
    const documentTxid = document.id('hex');
    const send = vi.fn(async () => ({ sendWithResults: [{ txid: documentTxid, status: 'unproven' }] }));
    const store = { load: async () => ({ stage: 'document-signed' as const, issuanceTxid, documentTxid }), save: vi.fn() };
    const storage: Parameters<typeof createCoveredDid>[2] = {
      async getRawTxOfKnownValidTransaction(id) { return (id === issuanceTxid ? issuance : document).toBinary(); },
      async withSetupFunding(allows, work) {
        const eligible = (tx: Transaction, vout: number) => allows({ txid: tx.id('hex'), vout } as Parameters<typeof allows>[0]);
        expect(eligible(receipt, 0)).toBe(true);
        expect(eligible(receipt, 1)).toBe(false);
        expect(eligible(personal, 0)).toBe(false);
        const result = await work();
        expect(eligible(receipt, 0)).toBe(false);
        expect(eligible(issuance, 0)).toBe(false);
        expect(eligible(issuance, 1)).toBe(true);
        expect(eligible(personal, 0)).toBe(false);
        return result;
      },
    };
    const pending = createCoveredDid({
      ...w, createAction: send, getPublicKey: async () => ({ publicKey: PrivateKey.fromRandom().toPublicKey().toString() }),
    } as WalletInterface, store, storage, { sponsored: true, paymentKey });
    if (mixed === 'neither') {
      await expect(pending).resolves.toMatchObject({ issuanceTxid, documentTxid });
      expect(send).toHaveBeenCalledOnce();
    } else {
      await expect(pending).rejects.toMatchObject({ name: 'SetupNotCovered' });
      expect(send).not.toHaveBeenCalled();
    }
  });
});
