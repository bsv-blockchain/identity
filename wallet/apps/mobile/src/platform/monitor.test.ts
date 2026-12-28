import { Monitor, Services } from '@bsv/wallet-toolbox-mobile';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  NEW_HEADER_FAILURE_BACKOFF_MS,
  NEW_HEADER_POLL_INTERVAL_MS,
  REVIEW_PROVEN_TXS_MAX_SPAN,
  REVIEW_PROVEN_TXS_MIN_INTERVAL_MS,
  STOP_DRAIN_MS,
  boundReviewProvenTxs,
  configureNewHeaderPolling,
  createWalletMonitor,
  stopMonitor,
} from './monitor';

function task(runTask: () => Promise<string>) {
  return {
    lastRunMsecsSinceEpoch: 0,
    triggerMsecs: NEW_HEADER_POLL_INTERVAL_MS,
    trigger: (_now: number) => ({ run: true }),
    runTask,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('configureNewHeaderPolling', () => {
  it('runs at once, then once a minute, not on every five-second pass', async () => {
    const t = task(async () => 'ok');
    configureNewHeaderPolling(t);
    expect(t.trigger(1_000).run).toBe(true);
    await expect(t.runTask()).resolves.toBe('ok');
    t.lastRunMsecsSinceEpoch = 1_000;
    expect(t.trigger(1_000 + 5_000).run).toBe(false);
    expect(t.trigger(1_000 + NEW_HEADER_POLL_INTERVAL_MS - 1).run).toBe(false);
    expect(t.trigger(1_000 + NEW_HEADER_POLL_INTERVAL_MS).run).toBe(true);
  });

  it('backs off five minutes after a failed header request', async () => {
    const onFailure = vi.fn();
    const err = new Error('Bad Gateway');
    const t = task(async () => {
      throw err;
    });
    configureNewHeaderPolling(t, { now: () => 10_000, onFailure });
    await expect(t.runTask()).resolves.toBe('');
    expect(onFailure).toHaveBeenCalledWith(err, 10_000 + NEW_HEADER_FAILURE_BACKOFF_MS);
    t.lastRunMsecsSinceEpoch = 10_000;
    expect(t.trigger(10_000 + NEW_HEADER_POLL_INTERVAL_MS).run).toBe(false);
    expect(t.trigger(10_000 + NEW_HEADER_FAILURE_BACKOFF_MS).run).toBe(true);
  });
});

describe('boundReviewProvenTxs', () => {
  // A tip of 900_100 with minBlockAge 100: the last eligible height is 900_000, the window 899_901..900_000.
  const FLOOR = 900_000 - REVIEW_PROVEN_TXS_MAX_SPAN + 1;
  const reviewTask = (o: { first?: number; checkpoint?: number; last?: number; tip?: number } = {}) => ({
    trigger: (_now: number) => ({ run: true }),
    maxHeightsPerRun: 500,
    minBlockAge: 100,
    getFirstProvenHeight: async () => o.first,
    getLastCheckpoint: async () =>
      o.checkpoint === undefined ? undefined : { reviewedThroughHeight: o.checkpoint, bootstrapComplete: true, retryRecovery: 'kept' },
    getLastReviewedHeight: async () => o.last,
    monitor: { chaintracks: { currentHeight: async () => o.tip ?? 900_100 } },
  });

  it('a new wallet with any proven transaction starts at the window, not at genesis', async () => {
    const t = reviewTask({ first: 0 });
    boundReviewProvenTxs(t);
    expect(await t.getFirstProvenHeight()).toBe(FLOOR);
  });

  it('a saved checkpoint far behind moves up to just before the window, keeping its other fields', async () => {
    const t = reviewTask({ checkpoint: 1_299 });
    boundReviewProvenTxs(t);
    expect(await t.getLastCheckpoint()).toEqual({ reviewedThroughHeight: FLOOR - 1, bootstrapComplete: true, retryRecovery: 'kept' });
  });

  it('a last reviewed height far behind moves up to just before the window', async () => {
    const t = reviewTask({ last: 1_299 });
    boundReviewProvenTxs(t);
    expect(await t.getLastReviewedHeight()).toBe(FLOOR - 1);
  });

  it('leaves heights inside the window, and "none", as they are', async () => {
    const t = reviewTask({ first: 899_950, checkpoint: 899_960, last: 899_970 });
    boundReviewProvenTxs(t);
    expect(await t.getFirstProvenHeight()).toBe(899_950);
    expect((await t.getLastCheckpoint())?.reviewedThroughHeight).toBe(899_960);
    expect(await t.getLastReviewedHeight()).toBe(899_970);
    const none = reviewTask();
    boundReviewProvenTxs(none);
    expect(await none.getFirstProvenHeight()).toBeUndefined();
    expect(await none.getLastCheckpoint()).toBeUndefined();
    expect(await none.getLastReviewedHeight()).toBeUndefined();
  });

  it('starts at 0 on a chain shorter than the window', async () => {
    const t = reviewTask({ first: 0, tip: 150 });
    boundReviewProvenTxs(t);
    expect(await t.getFirstProvenHeight()).toBe(0);
  });

  it('reviews at most 100 heights a run, at most every 10 minutes', () => {
    let now = 1_000;
    const t = reviewTask();
    boundReviewProvenTxs(t, { now: () => now });
    expect(t.maxHeightsPerRun).toBe(REVIEW_PROVEN_TXS_MAX_SPAN);
    expect(t.trigger(now).run).toBe(true);
    now += 60_000;
    expect(t.trigger(now).run).toBe(false);
    now = 1_000 + REVIEW_PROVEN_TXS_MIN_INTERVAL_MS;
    expect(t.trigger(now).run).toBe(true);
  });
});

describe('createWalletMonitor', () => {
  it("has wallet-toolbox's default tasks, with the header poll slowed to once a minute", () => {
    const m = createWalletMonitor('test', {} as never, new Services('test'));
    const names = m._tasks.map((t) => t.name);
    for (const n of ['NewHeader', 'CheckForProofs', 'SendWaiting', 'ReviewStatus', 'FailAbandoned']) expect(names).toContain(n);
    const newHeader = m._tasks.find((t) => t.name === 'NewHeader')!;
    newHeader.lastRunMsecsSinceEpoch = 1_000;
    expect(newHeader.trigger(1_000 + 5_000).run).toBe(false);
  });

  it("runs the toolbox's proven-transaction audit only over the last 100 eligible heights", async () => {
    // A wallet whose audit had reached height 1299 (a crawl from genesis, as on the emulator).
    const provider = {
      findMonitorEvents: async () => [
        { details: JSON.stringify({ reviewedThroughHeight: 1_299, bootstrapComplete: false, retryRecovery: { ranges: [], cursor: 0 } }) },
      ],
      getProvenTxsReviewStartHeight: async () => 0,
      findStaleMerkleRoots: async () => [],
      insertMonitorEvent: async () => 1,
    };
    const storage = { runAsStorageProvider: async (f: (p: unknown) => unknown) => f(provider) };
    const m = createWalletMonitor('test', storage as never, new Services('test'));
    const asked: number[] = [];
    m.chaintracks = {
      currentHeight: async () => 900_100,
      findHeaderForHeight: async (h: number) => (asked.push(h), { height: h, merkleRoot: '00'.repeat(32), hash: '00'.repeat(32) }),
    } as never;
    await m._tasks.find((t) => t.name === 'ReviewProvenTxs')!.runTask();
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.length).toBeLessThanOrEqual(REVIEW_PROVEN_TXS_MAX_SPAN);
    expect(Math.min(...asked)).toBe(900_000 - REVIEW_PROVEN_TXS_MAX_SPAN + 1);
  });

  it('is not running until started', () => {
    expect(createWalletMonitor('test', {} as never, new Services('test'))._tasksRunning).toBe(false);
  });
});

describe('stopMonitor', () => {
  it('stops the loop and waits for the pass in flight', async () => {
    let finish!: () => void;
    const m = { stopTasks: vi.fn(), _tasksRunningPromise: new Promise<void>((r) => (finish = r)) };
    let done = false;
    const p = stopMonitor(m as unknown as Monitor).then(() => (done = true));
    expect(m.stopTasks).toHaveBeenCalled();
    await Promise.resolve();
    expect(done).toBe(false);
    finish();
    await p;
    expect(done).toBe(true);
  });

  it('gives up waiting on a pass that hangs', async () => {
    vi.useFakeTimers();
    const m = { stopTasks: vi.fn(), _tasksRunningPromise: new Promise<void>(() => {}) };
    const p = stopMonitor(m as unknown as Monitor);
    const failed = expect(p).rejects.toThrow('still busy');
    await vi.advanceTimersByTimeAsync(STOP_DRAIN_MS);
    await failed;
  });

  it('returns at once for a monitor that never started', async () => {
    const m = { stopTasks: vi.fn() };
    await expect(stopMonitor(m as unknown as Monitor)).resolves.toBeUndefined();
  });
});
