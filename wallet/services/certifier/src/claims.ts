import type { VerifiedClaims } from 'identity-core'

export const CLAIMS_TTL_MS = 600_000

/** In-memory only, keyed by identity key. Never persisted, never logged. */
export class ClaimsStore {
  private readonly entries = new Map<string, { claims: VerifiedClaims; document?: string; expires: number }>()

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

  put(identityKey: string, claims: VerifiedClaims, document?: string): void {
    this.purge()
    this.entries.set(identityKey, { claims, document, expires: this.now() + CLAIMS_TTL_MS })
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
