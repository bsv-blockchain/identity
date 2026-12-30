import { describe, expect, it } from 'vitest';
import { due, nextStep, type Snapshot } from './readiness';
import { askIssuer } from './issuerStatus';

const now = Date.now();
const ready: Snapshot = { status: 'quiz', hasRecords: true, resume: false, complete: true, folderFailed: false,
  matches: true, words: now, fileCheck: now };
describe('recovery guidance', () => {
  it('prioritizes interruptions, missing words, incomplete records and failed saves over reminders', () => {
    expect(nextStep(ready)).toBe('current');
    expect(nextStep({ ...ready, resume: true, status: 'unchecked' })).toBe('finish');
    expect(nextStep({ ...ready, status: 'unchecked' })).toBe('saveWords');
    expect(nextStep({ ...ready, complete: false, folderFailed: true })).toBe('incomplete');
    expect(nextStep({ ...ready, folderFailed: true, matches: false })).toBe('folder');
    expect(nextStep({ ...ready, matches: false, words: undefined })).toBe('saveFile');
    expect(nextStep({ ...ready, status: 'restored', words: undefined })).toBe('checkWords');
    expect(nextStep({ ...ready, fileCheck: undefined })).toBe('checkFile');
    expect(nextStep({ ...ready, hasRecords: false, fileCheck: undefined })).toBe('current');
  });
  it('rehearses after 180 days and rejects future dates', () => {
    expect(due(now, now + 180 * 86400000)).toBe(true);
    expect(due(now, now + 179 * 86400000)).toBe(false);
    expect(due(now + 1, now)).toBe(true);
  });
});

describe('issuer reply', () => {
  const issuer = { identityKey: '02' + 'ab'.repeat(32), url: 'https://issuer.example' };
  const ok = { serial: 'card', issuer: issuer.identityKey, network: 'test', state: 'paused' };
  it('pins the authenticated issuer and refuses payments or a mismatched reply', async () => {
    const state = await askIssuer({ fetch: async (url, opts) => {
      expect(url).toBe(issuer.url + '/certificateStatus');
      expect(opts).toMatchObject({ allowPayments: false, requireMutualAuth: true, expectedIdentityKey: issuer.identityKey });
      expect(JSON.parse(opts!.body)).toEqual({ serial: 'card', network: 'test', action: 'pause' });
      return Response.json(ok);
    } }, issuer, 'test', 'card', 'pause');
    expect(state).toBe('paused');
    for (const bad of [{ network: 'main' }, { issuer: 'other' }, { serial: 'old' }, { state: 'issued' }, { state: 'toString' }]) {
      await expect(askIssuer({ fetch: async () => Response.json({ ...ok, ...bad }) }, issuer, 'test', 'card', 'pause')).rejects.toThrow();
    }
  });
});
