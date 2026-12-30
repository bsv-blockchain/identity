import { randomUUID } from 'node:crypto'
import type { VerifiedClaims } from 'identity-core'

export const CLAIMS_TTL_MS = 600_000

/** In-memory only, keyed by identity key. Never persisted, never logged. */
export class ClaimsStore {
  private readonly entries = new Map<string, { claims: VerifiedClaims; document?: string; expires: number; requestId: string }>()

  constructor(private readonly now: () => number = Date.now) {}

  private timer: ReturnType<typeof setInterval> | null = null

  get size(): number {
    return this.entries.size
  }

  /** Delete every expired entry. */
  purge(): void {
    const t = this.now()
    for (const [k, e] of this.entries) if (t >= e.expires) this.entries.delete(k)
  }

  start(intervalMs = 60_000): void {
    if (this.timer) return
    this.timer = setInterval(() => this.purge(), intervalMs)
    this.timer.unref()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  put(identityKey: string, claims: VerifiedClaims, document?: string): string {
    this.purge()
    const requestId = randomUUID()
    this.entries.set(identityKey, { claims, document, requestId, expires: this.now() + CLAIMS_TTL_MS })
    return requestId
  }

  /** Checking cost never consumes or refreshes permission to issue a certificate. */
  setupDocument(identityKey: string, requestId: string): string | undefined {
    const e = this.entries.get(identityKey)
    return e && e.requestId === requestId && this.now() < e.expires ? e.document : undefined
  }

  take(identityKey: string): VerifiedClaims | null {
    return this.takeVerified(identityKey)?.claims ?? null
  }

  takeVerified(identityKey: string) {
    const e = this.entries.get(identityKey)
    if (!e) return null
    this.entries.delete(identityKey)
    return this.now() < e.expires ? e : null
  }
}
