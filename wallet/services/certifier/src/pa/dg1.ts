/**
 * Rebuild EF.DG1 from the MRZ string returned by the NFC reader (which does not
 * expose raw DG bytes): `0x61 L { 0x5F1F L <mrz ascii> }` with BER lengths.
 */
export function buildDg1(mrz: string): Uint8Array<ArrayBuffer> {
  const mrzBytes = Uint8Array.from(mrz, (c) => c.charCodeAt(0) & 0xff)
  const inner = concat(Uint8Array.of(0x5f, 0x1f), berLength(mrzBytes.length), mrzBytes)
  return concat(Uint8Array.of(0x61), berLength(inner.length), inner)
}

function berLength(n: number): Uint8Array {
  if (n < 0x80) return Uint8Array.of(n)
  if (n <= 0xff) return Uint8Array.of(0x81, n)
  return Uint8Array.of(0x82, n >> 8, n & 0xff)
}

function concat(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let off = 0
  for (const p of parts) {
    out.set(p, off)
    off += p.length
  }
  return out
}
