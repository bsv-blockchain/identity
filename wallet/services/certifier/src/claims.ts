import type { PassportClaims } from 'identity-core'

export const CLAIMS_TTL_MS = 600_000

/** In-memory only, keyed by identity key. Never persisted, never logged. */
export class ClaimsStore {
  private readonly entries = new Map<string, { claims: PassportClaims; expires: number }>()

  constructor(private readonly now: () => number = Date.now) {}

  put(identityKey: string, claims: PassportClaims): void {
    this.entries.set(identityKey, { claims, expires: this.now() + CLAIMS_TTL_MS })
  }

  take(identityKey: string): PassportClaims | null {
    const e = this.entries.get(identityKey)
    if (!e) return null
    this.entries.delete(identityKey)
    return this.now() < e.expires ? e.claims : null
  }
}
