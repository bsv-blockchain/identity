/** The only fields the certifier may ever log. No PII. */
export type LogMeta = { did?: string; serial?: string; identityKey?: string }

const ALLOWED = ['did', 'serial', 'identityKey'] as const

export const log = {
  info(event: string, meta?: LogMeta): void {
    const line: Record<string, unknown> = { event, ts: new Date().toISOString() }
    if (meta !== undefined) {
      const m = meta as Record<string, unknown>
      for (const k of ALLOWED) if (m[k] !== undefined) line[k] = m[k]
    }
    console.log(JSON.stringify(line))
  }
}
