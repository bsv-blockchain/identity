import { Monitor, type Services, type WalletStorageManager } from '@bsv/wallet-toolbox-mobile';
import type { Chain } from '../config';

/**
 * wallet-toolbox's Monitor, run on the phone over the wallet's own database: it broadcasts what
 * is waiting, fetches merkle proofs (unproven to completed), fails abandoned transactions so their
 * inputs come back, and follows reorgs. A wallet-infra storage server does this on the server;
 * with the data on the phone, nothing else would. After bsv-blockchain/bsv-wallet
 * (packages/expo-wallet-toolbox/core/walletMonitor.ts and its WalletContext), without the tasks
 * for features this app doesn't have (offline payments, tokens, inbox, backup).
 */

const dev = () => typeof __DEV__ !== 'undefined' && __DEV__;

export const NEW_HEADER_POLL_INTERVAL_MS = 60_000;
export const NEW_HEADER_FAILURE_BACKOFF_MS = 5 * 60_000;
/** How long closing the wallet waits for a pass in flight before refusing to close the database. */
export const STOP_DRAIN_MS = 7_000;

interface NewHeaderTask {
  lastRunMsecsSinceEpoch: number;
  triggerMsecs?: number;
  trigger: (nowMsecsSinceEpoch: number) => { run: boolean };
  runTask: () => Promise<string>;
}

/**
 * TaskNewHeader declares a one-minute interval but its trigger returns true on every five-second
 * pass (toolbox 2.18.1), a Chaintracks request each time. Poll once a minute, and back off five
 * minutes after a failed request.
 */
export function configureNewHeaderPolling(
  task: NewHeaderTask,
  o: { now?: () => number; onFailure?: (error: unknown, retryAt: number) => void } = {}
): void {
  const now = o.now ?? Date.now;
  const interval = Math.max(task.triggerMsecs ?? 0, NEW_HEADER_POLL_INTERVAL_MS);
  const run = task.runTask.bind(task);
  let retryAt = 0;
  task.trigger = (t) => ({
    run: t >= retryAt && (task.lastRunMsecsSinceEpoch === 0 || t - task.lastRunMsecsSinceEpoch >= interval),
  });
  task.runTask = async () => {
    try {
      const log = await run();
      retryAt = 0;
      return log;
    } catch (e) {
      retryAt = now() + NEW_HEADER_FAILURE_BACKOFF_MS;
      o.onFailure?.(e, retryAt);
      return '';
    }
  };
}

export const REVIEW_PROVEN_TXS_MAX_SPAN = 100;
export const REVIEW_PROVEN_TXS_MIN_INTERVAL_MS = 10 * 60_000;

interface ReviewProvenTxsTask {
  trigger: (nowMsecsSinceEpoch: number) => { run: boolean };
  maxHeightsPerRun: number;
  minBlockAge: number;
  getFirstProvenHeight: () => Promise<number | undefined>;
  getLastCheckpoint: () => Promise<{ reviewedThroughHeight: number } | undefined>;
  getLastReviewedHeight: () => Promise<number | undefined>;
  monitor: { chaintracks: { currentHeight: () => Promise<number> } };
}

/**
 * TaskReviewProvenTxs re-checks the merkle roots of proven transactions, from the first proven
 * height up, asking Chaintracks for one header per height. The storage reports that first height
 * as 0 once any transaction is proven (StorageProvider.getProvenTxsReviewStartHeight, toolbox
 * 2.18.1), so a wallet walks from genesis: 1.7M requests, 100 a minute while the app is open. As in
 * bsv-wallet (boundReviewProvenTxs), review only the last 100 heights old enough to review, at
 * most every 10 minutes. The task starts at max(first proven, last reviewed + 1), the last
 * reviewed height coming from its saved checkpoint when it has one, so all three are raised.
 */
export function boundReviewProvenTxs(task: ReviewProvenTxsTask, o: { now?: () => number } = {}): void {
  task.maxHeightsPerRun = Math.min(task.maxHeightsPerRun, REVIEW_PROVEN_TXS_MAX_SPAN);
  const floor = async () => {
    const tip = await task.monitor.chaintracks.currentHeight();
    return Math.max(0, tip - task.minBlockAge - REVIEW_PROVEN_TXS_MAX_SPAN + 1);
  };
  const first = task.getFirstProvenHeight.bind(task);
  task.getFirstProvenHeight = async () => {
    const h = await first();
    return h === undefined ? undefined : Math.max(h, await floor());
  };
  const checkpoint = task.getLastCheckpoint.bind(task);
  task.getLastCheckpoint = async () => {
    const c = await checkpoint();
    return c === undefined ? undefined : { ...c, reviewedThroughHeight: Math.max(c.reviewedThroughHeight, (await floor()) - 1) };
  };
  const last = task.getLastReviewedHeight.bind(task);
  task.getLastReviewedHeight = async () => {
    const h = await last();
    return h === undefined ? undefined : Math.max(h, (await floor()) - 1);
  };
  const trigger = task.trigger.bind(task);
  const now = o.now ?? Date.now;
  let lastRunAt: number | undefined;
  task.trigger = (t) => {
    const base = trigger(t);
    if (!base.run) return base;
    const at = now();
    if (lastRunAt !== undefined && at - lastRunAt < REVIEW_PROVEN_TXS_MIN_INTERVAL_MS) return { run: false };
    lastRunAt = at;
    return base;
  };
}

/** A Monitor with the default tasks over `storage`, not yet started. */
export function createWalletMonitor(chain: Chain, storage: WalletStorageManager, services: Services): Monitor {
  const options = Monitor.createDefaultWalletMonitorOptions(chain, storage, services);
  // Development builds only: txids are not shown to anyone else.
  options.logging = (...line: unknown[]) => {
    if (dev()) console.log('[monitor]', ...line);
  };
  options.onTransactionStatusChanged = async (txid, status) => {
    if (dev()) console.log(`[monitor] ${txid} is now ${status}`);
  };
  options.onTransactionProven = async ({ txid, blockHeight }) => {
    if (dev()) console.log(`[monitor] ${txid} proven at height ${blockHeight}`);
  };
  const monitor = new Monitor(options);
  monitor.addDefaultTasks();
  // Releases expired action batches (toolbox 2.18). The phone storage has none: it is vendored from
  // before them and throws "Not implemented", which the loop would log to monitor_events each minute.
  monitor.removeTask('CleanupActionBatches');
  const review = monitor._tasks.find((t) => t.name === 'ReviewProvenTxs');
  if (review) boundReviewProvenTxs(review as unknown as ReviewProvenTxsTask);
  const newHeader = monitor._tasks.find((t) => t.name === 'NewHeader');
  if (newHeader) {
    configureNewHeaderPolling(newHeader as unknown as NewHeaderTask, {
      onFailure: (e, retryAt) => {
        if (dev()) console.warn(`[monitor] header request failed; retrying after ${new Date(retryAt).toISOString()}:`, e);
      },
    });
  }
  return monitor;
}

/** Runs the task loop in the background. A loop that dies is logged; the wallet works without it until it is opened again. */
export function startMonitor(monitor: Monitor): void {
  monitor.startTasks().catch((e: unknown) => {
    if (dev()) console.warn('[monitor] stopped:', e);
  });
}

/**
 * Stops the loop and waits (at most STOP_DRAIN_MS) for a pass in flight, so the database isn't
 * closed under a running task. stopTasks only clears a flag the loop reads between passes.
 */
export async function stopMonitor(monitor: Monitor): Promise<void> {
  monitor.stopTasks();
  const running = monitor._tasksRunningPromise;
  if (!running) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([running, new Promise<void>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Wallet is still busy. Try again.')), STOP_DRAIN_MS);
    })]);
  } finally {
    clearTimeout(timer);
  }
}
