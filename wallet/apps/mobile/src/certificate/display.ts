// What the certificate list shows. Pure data and mapping, no wallet access. The document screen's
// checks and fields are in ./detail.ts.

/** Serial numbers are base64 and long; the list shows the head only. */
export function shortSerial(serial: string): string {
  return serial.length <= 12 ? serial : `${serial.slice(0, 8)}…${serial.slice(-4)}`;
}
