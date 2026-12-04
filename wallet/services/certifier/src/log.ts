/** The only fields the certifier may ever log. No PII. */
export type LogMeta = { did?: string; serial?: string; identityKey?: string }

const EVENT_RE = /^[a-z0-9._-]{1,64}$/
const ALLOWED = ['did', 'serial', 'identityKey'] as const

export const log = {
  info(event: string, meta?: LogMeta): void {
    const safeEvent = EVENT_RE.test(String(event)) ? event : 'invalid-event'
    const line: Record<string, unknown> = { event: safeEvent, ts: new Date().toISOString() }
    if (meta !== undefined) {
      const m = meta as Record<string, unknown>
      for (const k of ALLOWED) if (typeof m[k] === 'string') line[k] = m[k]
    }
    console.log(JSON.stringify(line))
  }
}
