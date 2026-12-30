import type { CertificateResult } from '@bsv/sdk';
import { describe, expect, it, vi } from 'vitest';
import { localDay, searchHelp } from '../i18n';
import { cardFromFields } from './card';
import { collectCards, homeStep, waitForCards } from './home';

const empty = { resume: false, pending: false, cards: 0, unreadable: 0, backedUp: false };
const service = { identityKey: 'trusted', url: 'https://issuer.example' };
describe('Home', () => {
  it('only suggests setup when there is no recovery, pending payment or damaged card', () => {
    expect(homeStep(empty)).toBe('words');
    expect(homeStep({ ...empty, backedUp: true })).toBe('passport');
    expect(homeStep({ ...empty, unreadable: 1 })).toBe('repair');
    expect(homeStep({ ...empty, cards: 2, unreadable: 1 })).toBe('cards');
    expect(homeStep({ ...empty, pending: true, cards: 1 })).toBe('pending');
    expect(homeStep({ ...empty, pending: true, resume: true })).toBe('restore');
  });
  it('isolates damaged records without manufacturing a card or attributing a different issuer', async () => {
    const certificates = ['error', 'empty', 'good', 'different', 'paused'].map(serialNumber =>
      ({ serialNumber, certifier: serialNumber === 'different' ? 'unknown' : 'trusted', subject: 'me' } as CertificateResult));
    const result = await collectCards(certificates, ['trusted'], async c => {
      if (c.serialNumber === 'error') throw Error();
      const fields: Record<string, string> = { tier: '1', paResult: 'passive-authentication-passed' };
      if (c.serialNumber !== 'empty') fields.givenNames = 'LÉA';
      return fields;
    }, s => s === 'paused' ? 'Paused' : undefined, service);
    expect(result.unreadable).toEqual(['error', 'empty']);
    expect(result.cards).toHaveLength(3);
    expect(result.cards[0]).toMatchObject({ issuer: 'issuer.example', card: { name: 'Léa' } });
    expect(result.cards[1]?.issuer).toBeUndefined();
    expect(result.cards[1]?.card.issuerUnchecked).toBe(true);
    expect(result.cards[2]?.card.warning).toBe('Paused');
  });
  it('limits a stuck read, cleans up and allows a new attempt', async () => {
    vi.useFakeTimers();
    try {
      const check = expect(waitForCards(new Promise(() => {}), 250)).rejects.toThrow('timed out');
      await vi.advanceTimersByTimeAsync(250);
      await check;
      expect(await waitForCards(Promise.resolve(2))).toBe(2);
      expect(vi.getTimerCount()).toBe(0);
    } finally { vi.useRealTimers(); }
  });
  it('handles non-Latin initials, long names and local calendar dates', () => {
    const card = cardFromFields({ givenNames: '𠮷田', surname: '山'.repeat(120) });
    expect(card.initials).toEqual('𠮷山');
    expect(card.name).toHaveLength(124);
    expect(localDay('2032-01-01', null, 'en-US')).toBe('Jan 1, 2032');
    expect(localDay('2032-01-01', null, 'de-DE')).toMatch(/^1\./);
    expect(searchHelp('NfC')).toHaveLength(1);
    expect(searchHelp('change phone').length).toBeGreaterThan(0);
  });
});
