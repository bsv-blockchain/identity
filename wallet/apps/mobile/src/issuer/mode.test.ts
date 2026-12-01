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
  it('uses the certifier only when chosen and configured in this build', () => {
    expect(effectiveIssuer('certifier', true)).toBe('certifier');
    expect(effectiveIssuer('certifier', false)).toBe('self');
    expect(effectiveIssuer('self', true)).toBe('self');
  });
});

describe('issuerToggle', () => {
  it('is locked on self-signed, with the reason, when the build has no certifier', () => {
    const t = issuerToggle(false, 'unknown');
    expect(t.enabled).toBe(false);
    expect(t.hint).toMatch(/EXPO_PUBLIC_CERTIFIER_URL/);
  });

  it('is locked while checking and when the certifier does not answer', () => {
    expect(issuerToggle(true, 'checking')).toMatchObject({ enabled: false });
    const down = issuerToggle(true, 'down');
    expect(down.enabled).toBe(false);
    expect(down.hint).toMatch(/didn't respond/);
  });

  it('is enabled when the configured certifier answers', () => {
    expect(issuerToggle(true, 'up')).toEqual({ enabled: true, hint: null });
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
