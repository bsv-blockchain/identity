import { describe, expect, it } from 'vitest';
import { REFRESH_EVERY_MS, refreshMasterList, type RefreshDeps } from './masterListRefresh';

const NOW = 1_800_000_000_000;

function deps(over: Partial<RefreshDeps> & { verified?: { certificateCount: number; signed: boolean } } = {}) {
  const log: string[] = [];
  let meta: { count: number; checkedAt: number } | null = null;
  const d: RefreshDeps = {
    url: 'https://lists.example/icao.ml',
    now: NOW,
    readMeta: async () => meta,
    writeMeta: async (m) => {
      meta = m;
      log.push(`meta ${m.count}`);
    },
    download: async () => new Uint8Array([1, 2, 3]),
    writeCandidate: async () => '/cache/candidate.ml',
    verify: async () => over.verified ?? { certificateCount: 600, signed: true },
    adopt: async (p) => {
      log.push(`adopt ${p}`);
    },
    discard: async (p) => {
      log.push(`discard ${p}`);
    },
    bundledCount: async () => 581,
    ...over,
  };
  return { d, log, meta: () => meta, setMeta: (m: typeof meta) => (meta = m) };
}

describe('refreshMasterList', () => {
  it('does nothing without a configured source', async () => {
    const { d, log } = deps({ url: null });
    expect(await refreshMasterList(d)).toBe('not-configured');
    expect(log).toEqual([]);
  });

  it('adopts a signed list at least as large as the one in use, and records it', async () => {
    const { d, log, meta } = deps();
    expect(await refreshMasterList(d)).toBe('adopted');
    expect(log).toEqual(['adopt /cache/candidate.ml', 'meta 600']);
    expect(meta()).toEqual({ count: 600, checkedAt: NOW });
  });

  it('refuses an unsigned file: whoever served it would choose the trusted CSCAs', async () => {
    const { d, log } = deps({ verified: { certificateCount: 900, signed: false } });
    expect(await refreshMasterList(d)).toBe('refused-unsigned');
    expect(log).toContain('discard /cache/candidate.ml');
    expect(log.some((l) => l.startsWith('adopt'))).toBe(false);
  });

  it('refuses a signed list smaller than the one in use (a stale list served again)', async () => {
    const bundled = deps({ verified: { certificateCount: 580, signed: true } });
    expect(await refreshMasterList(bundled.d)).toBe('refused-smaller');
    expect(bundled.log).toContain('discard /cache/candidate.ml');
    const adopted = deps({ verified: { certificateCount: 590, signed: true } });
    adopted.setMeta({ count: 600, checkedAt: NOW - REFRESH_EVERY_MS - 1 });
    expect(await refreshMasterList(adopted.d)).toBe('refused-smaller');
    expect(adopted.log.some((l) => l.startsWith('adopt'))).toBe(false);
  });

  it('checks at most once a week, counting refusals as checks', async () => {
    const { d, setMeta } = deps();
    setMeta({ count: 600, checkedAt: NOW - REFRESH_EVERY_MS + 1000 });
    expect(await refreshMasterList(d)).toBe('fresh');
    const refused = deps({ verified: { certificateCount: 1, signed: true } });
    await refreshMasterList(refused.d);
    expect(refused.meta()?.checkedAt).toBe(NOW);
  });

  it('a failed download or check keeps the list in use and tries again next time', async () => {
    const down = deps({
      download: async () => {
        throw new Error('503');
      },
    });
    expect(await refreshMasterList(down.d)).toBe('failed');
    expect(down.meta()).toBeNull();
    const bad = deps({
      verify: async () => {
        throw new Error('not a list');
      },
    });
    expect(await refreshMasterList(bad.d)).toBe('failed');
    expect(bad.log).toContain('discard /cache/candidate.ml');
    expect(bad.meta()).toBeNull();
  });
});
