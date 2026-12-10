/**
 * Fetching a newer CSCA master list after install, after the reader example's
 * example/masterList.ts. The list bundled at build time (scripts/bundle-master-list.mjs) is the
 * default and the fallback; this lets a newly published CSCA reach the phone without a release.
 *
 * What makes it safe is the signature, not the server: a list is adopted only when the reader's
 * verifyMasterList confirms ICAO's signature against the anchor compiled into the library. So
 * whoever serves the file can withhold an update but can't choose which CSCAs the phone trusts.
 * The one thing the signature can't show is age (the reader reports no date), so a list with
 * fewer certificates than the one in use is refused: serving an older list again must not drop
 * newer CSCAs. A failed download or check leaves the list in use as it is.
 *
 * Off until EXPO_PUBLIC_MASTER_LIST_URL is set: where to host ICAO's list (its terms restrict
 * redistribution) is not decided yet.
 */

export const REFRESH_EVERY_MS = 7 * 24 * 60 * 60 * 1000;

export type RefreshResult = 'not-configured' | 'fresh' | 'adopted' | 'refused-unsigned' | 'refused-smaller' | 'failed';

/** What the last completed check found: the adopted list's size, and when. */
export type RefreshMeta = { count: number; checkedAt: number };

export type RefreshDeps = {
  url: string | null;
  now: number;
  readMeta(): Promise<RefreshMeta | null>;
  writeMeta(meta: RefreshMeta): Promise<void>;
  /** The list's bytes; throws on a failed request. */
  download(url: string): Promise<Uint8Array>;
  /** Writes a fresh candidate file and returns its path. */
  writeCandidate(bytes: Uint8Array): Promise<string>;
  verify(path: string): Promise<{ certificateCount: number; signed: boolean }>;
  /** Makes the candidate the list in use. */
  adopt(path: string): Promise<void>;
  discard(path: string): Promise<void>;
  /** Certificates in the bundled list; 0 when the build has none. */
  bundledCount(): Promise<number>;
};

export async function refreshMasterList(d: RefreshDeps): Promise<RefreshResult> {
  if (d.url === null) return 'not-configured';
  const meta = await d.readMeta();
  if (meta !== null && d.now - meta.checkedAt < REFRESH_EVERY_MS) return 'fresh';

  let candidate: string | null = null;
  try {
    candidate = await d.writeCandidate(await d.download(d.url));
    const info = await d.verify(candidate);
    const inUse = meta?.count ?? (await d.bundledCount());
    const verdict: RefreshResult = !info.signed ? 'refused-unsigned' : info.certificateCount < inUse ? 'refused-smaller' : 'adopted';
    if (verdict === 'adopted') {
      await d.adopt(candidate);
      candidate = null;
      await d.writeMeta({ count: info.certificateCount, checkedAt: d.now });
    } else {
      // A completed check, even a refusal: don't fetch again until the next interval.
      await d.writeMeta({ count: inUse, checkedAt: d.now });
    }
    return verdict;
  } catch {
    return 'failed';
  } finally {
    if (candidate !== null) await d.discard(candidate).catch(() => undefined);
  }
}
