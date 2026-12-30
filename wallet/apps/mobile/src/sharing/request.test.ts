import { describe, expect, it, vi } from 'vitest';
import { cardFromFields } from '../identity/card';
import { eligible, exchange, readRequest, requestCode } from './request';

const service = { identityKey: '02' + 'a'.repeat(64), url: 'https://issuer.example' };
const id = '45cc7e76-cf23-4caa-921d-dbae4ee1b770';
describe('one-time checks', () => {
  it('accepts only a request for the local issuer and network, with no external URL', () => {
    const code = requestCode('test', service, id);
    expect(readRequest(code, 'test', service)).toBe(id);
    expect(readRequest(code, 'main', service)).toBeUndefined();
    for (const raw of [code + ':https://other.example', code.replace('02a', '03a'), 'https://other.example/' + code, code.slice(1)]) {
      expect(readRequest(raw, 'test', service)).toBeUndefined();
    }
  });
  it('excludes expired, locally signed, unknown and paused cards', () => {
    const card = cardFromFields({ documentExpiry: '2034-01-01' });
    const item = { card, serial: 'a', photo: null, issuer: 'issuer.example' };
    const now = new Date(2030, 0, 1);
    expect(eligible(item, now)).toBe(true);
    expect(eligible(item, new Date(2034, 0, 2))).toBe(false);
    for (const diff of [{ expires: null }, { selfSigned: true }, { issuerUnchecked: true }, { warning: 'Paused' }]) {
      expect(eligible({ ...item, card: { ...card, ...diff } }, now)).toBe(false);
    }
  });
  it('requires an authenticated, matching issuer response for the action and code', async () => {
    const good = { issuer: service.identityKey, network: 'test', id, state: 'confirmed' };
    const request = { action: 'redeem' as const, id };
    const fetch = vi.fn(async () => Response.json(good));
    expect((await exchange({ fetch }, service, 'test', request)).state).toBe('confirmed');
    expect(fetch).toHaveBeenCalledWith(service.url + '/presentation', expect.objectContaining({
      expectedIdentityKey: service.identityKey, requireMutualAuth: true, allowPayments: false,
    }));
    for (const changed of [{ issuer: 'other' }, { network: 'main' }, { state: 'approved' }, { id: id.replace('45cc', 'aaaa') }]) {
      fetch.mockResolvedValueOnce(Response.json({ ...good, ...changed }));
      await expect(exchange({ fetch }, service, 'test', request)).rejects.toThrow();
    }
  });
});
