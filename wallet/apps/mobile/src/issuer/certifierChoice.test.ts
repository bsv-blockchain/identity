import { describe, expect, it } from 'vitest';
import { certifierLabel, certifierUrlProblem, isIdentityKey, parseCertifier, serializeCertifier } from './certifierChoice';

const KEY = '0241b3e8e32a385c7c542a27eba10948f3000fbcc5d182bc0f4c016a04accda3a5';
const URL_ = 'https://cert.example.com';

describe('certifierUrlProblem', () => {
  // @bsv/sdk issues certificates only from an https URL on a public DNS hostname.
  it('accepts an https URL on a public hostname', () => {
    expect(certifierUrlProblem(URL_)).toBeNull();
    expect(certifierUrlProblem('https://name.trycloudflare.com/')).toBeNull();
  });

  it.each([
    ['', /Enter/],
    [' https://cert.example.com', /spaces/],
    ['cert.example.com', /https:\/\//],
    ['http://cert.example.com', /https/],
    ['https://localhost:8080', /public/],
    ['https://192.168.1.20', /public/],
    ['https://certifier', /public/],
    ['https://u:p@cert.example.com', /user name/],
    ['https://cert.example.com/?a=1', /query/],
  ])('refuses %j', (url, why) => {
    expect(certifierUrlProblem(url)).toMatch(why);
  });
});

describe('isIdentityKey', () => {
  it('accepts a compressed public key in hex', () => {
    expect(isIdentityKey(KEY)).toBe(true);
  });

  it.each(['', 'nope', KEY.slice(0, 64), `04${KEY.slice(2)}`, KEY.toUpperCase()])('refuses %j', (k) => {
    expect(isIdentityKey(k)).toBe(false);
  });
});

describe('parseCertifier', () => {
  const env = { url: URL_, identityKey: KEY };

  it('reads a stored certifier, trailing slash dropped', () => {
    const other = { url: 'https://mine.example.org/', identityKey: KEY };
    expect(parseCertifier(serializeCertifier(other), env)).toEqual({ url: 'https://mine.example.org', identityKey: KEY });
  });

  it('reads a stored "none" as none, even when the build has one', () => {
    expect(parseCertifier(serializeCertifier(null), env)).toBeNull();
  });

  it("falls back to the build's certifier with nothing stored", () => {
    expect(parseCertifier(null, env)).toEqual(env);
  });

  it('is none when the build has none, or only half of one', () => {
    expect(parseCertifier(null, { url: undefined, identityKey: undefined })).toBeNull();
    expect(parseCertifier(null, { url: URL_, identityKey: undefined })).toBeNull();
    expect(parseCertifier(null, { url: '', identityKey: KEY })).toBeNull();
  });

  it('is none for anything unusable', () => {
    expect(parseCertifier('not json', env)).toBeNull();
    expect(parseCertifier(JSON.stringify({ url: 'http://cert.example.com', identityKey: KEY }), env)).toBeNull();
    expect(parseCertifier(JSON.stringify({ url: URL_, identityKey: 'bad' }), env)).toBeNull();
    expect(parseCertifier(null, { url: 'https://localhost', identityKey: KEY })).toBeNull();
  });
});

describe('certifierLabel', () => {
  it('shows the host, or none', () => {
    expect(certifierLabel({ url: 'https://cert.example.com:8443', identityKey: KEY })).toBe('cert.example.com:8443');
    expect(certifierLabel(null)).toBe('None');
  });
});
