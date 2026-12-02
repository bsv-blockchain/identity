import { describe, expect, it } from 'vitest';
import { parseStorageChoice, serializeStorageChoice, storageLabel, storageUrlProblem } from './choice';

describe('parseStorageChoice', () => {
  it('reads a stored choice', () => {
    expect(parseStorageChoice('local', undefined)).toEqual({ kind: 'local' });
    expect(parseStorageChoice('https://store.example', 'https://env.example')).toEqual({ kind: 'remote', url: 'https://store.example' });
    expect(parseStorageChoice('local', 'https://env.example')).toEqual({ kind: 'local' });
  });

  it('with nothing stored, uses the build URL if it has one, else this phone', () => {
    expect(parseStorageChoice(null, 'https://env.example')).toEqual({ kind: 'remote', url: 'https://env.example' });
    expect(parseStorageChoice(null, undefined)).toEqual({ kind: 'local' });
    expect(parseStorageChoice(null, '')).toEqual({ kind: 'local' });
  });

  it('falls back to this phone for anything it cannot use', () => {
    expect(parseStorageChoice('http://192.168.1.5:8098', undefined)).toEqual({ kind: 'local' });
    expect(parseStorageChoice('garbage', undefined)).toEqual({ kind: 'local' });
    expect(parseStorageChoice(null, 'http://example.com')).toEqual({ kind: 'local' });
  });

  it('round-trips through serializeStorageChoice', () => {
    for (const c of [{ kind: 'local' } as const, { kind: 'remote', url: 'http://localhost:8098' } as const]) {
      expect(parseStorageChoice(serializeStorageChoice(c), undefined)).toEqual(c);
    }
  });
});

describe('storageUrlProblem', () => {
  it('accepts https anywhere and http only on this device', () => {
    expect(storageUrlProblem('https://store.example')).toBeNull();
    expect(storageUrlProblem('https://abc.trycloudflare.com/')).toBeNull();
    expect(storageUrlProblem('http://localhost:8098')).toBeNull();
    expect(storageUrlProblem('http://127.0.0.1:8098')).toBeNull();
  });

  it('says why a URL is refused', () => {
    expect(storageUrlProblem('')).toMatch(/Enter/);
    expect(storageUrlProblem('store.example')).toMatch(/full address/);
    expect(storageUrlProblem('http://192.168.1.5:8098')).toMatch(/https/);
    expect(storageUrlProblem('http://10.0.2.2:8098')).toMatch(/adb reverse/);
    expect(storageUrlProblem('ftp://store.example')).toMatch(/https/);
    expect(storageUrlProblem('https://u:p@store.example')).toMatch(/password, query/);
    expect(storageUrlProblem('https://store.example?x=1')).toMatch(/password, query/);
    expect(storageUrlProblem(' https://store.example')).toMatch(/spaces/);
  });
});

describe('storageLabel', () => {
  it('names where the wallet data is kept', () => {
    expect(storageLabel({ kind: 'local' })).toBe('On this phone');
    expect(storageLabel({ kind: 'remote', url: 'https://store.example:8443/x' })).toBe('store.example:8443');
  });
});
