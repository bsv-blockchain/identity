import { describe, expect, it, vi } from 'vitest';
import { checkCertifierHealth, effectiveIssuer, issuerToggle, parseIssuerMode } from './mode';

describe('parseIssuerMode', () => {
  it('reads a stored choice and defaults to self-signed', () => {
    expect(parseIssuerMode('certifier')).toBe('certifier');
    expect(parseIssuerMode('self')).toBe('self');
    expect(parseIssuerMode(null)).toBe('self');
    expect(parseIssuerMode('anything')).toBe('self');
  });
});

describe('effectiveIssuer', () => {
  it('uses the certifier only when chosen, configured in this build, and the wallet is on a storage server', () => {
    expect(effectiveIssuer('certifier', true, true)).toBe('certifier');
    expect(effectiveIssuer('certifier', false, true)).toBe('self');
    expect(effectiveIssuer('self', true, true)).toBe('self');
    expect(effectiveIssuer('certifier', true, false)).toBe('self');
  });
});

describe('issuerToggle', () => {
  it('is locked on self-signed, with the reason, when the build has no certifier', () => {
    const t = issuerToggle(false, 'unknown', true);
    expect(t.enabled).toBe(false);
    expect(t.hint).toMatch(/EXPO_PUBLIC_CERTIFIER_URL/);
  });

  it('is locked while checking and when the certifier does not answer', () => {
    expect(issuerToggle(true, 'checking', true)).toMatchObject({ enabled: false });
    const down = issuerToggle(true, 'down', true);
    expect(down.enabled).toBe(false);
    expect(down.hint).toMatch(/didn't respond/);
  });

  it('is enabled when the configured certifier answers and the wallet is on a storage server', () => {
    expect(issuerToggle(true, 'up', true)).toEqual({ enabled: true, hint: null });
  });

  it('is locked while the wallet data is on this phone, and says to set a storage server', () => {
    const t = issuerToggle(true, 'up', false);
    expect(t.enabled).toBe(false);
    expect(t.hint).toMatch(/storage server/);
  });
});

describe('checkCertifierHealth', () => {
  const url = 'https://certifier.example';

  it('is up on 200 { ok: true } from /health', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    expect(await checkCertifierHealth(url, f)).toBe(true);
    expect(f).toHaveBeenCalledWith(`${url}/health`, expect.objectContaining({ method: 'GET' }));
  });

  it('copes with a trailing slash on the URL', async () => {
    const f = vi.fn(async () => new Response('{"ok":true}', { status: 200 }));
    await checkCertifierHealth(`${url}/`, f);
    expect(f).toHaveBeenCalledWith(`${url}/health`, expect.anything());
  });

  it('is down on any other status, a body without ok, or a network error', async () => {
    expect(await checkCertifierHealth(url, async () => new Response('', { status: 401 }))).toBe(false);
    expect(await checkCertifierHealth(url, async () => new Response('{}', { status: 200 }))).toBe(false);
    expect(await checkCertifierHealth(url, async () => new Response('not json', { status: 200 }))).toBe(false);
    expect(
      await checkCertifierHealth(url, async () => {
        throw new TypeError('Network request failed');
      })
    ).toBe(false);
  });

  it('gives up after the timeout', async () => {
    const hang = (_u: string, init?: RequestInit) =>
      new Promise<Response>((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    expect(await checkCertifierHealth(url, hang, 20)).toBe(false);
  });
});
