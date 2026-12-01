// What the certificate screen shows. Pure data and mapping, no wallet access.

export type CheckStatus = 'pass' | 'notChecked';

export type CheckRowData = { status: CheckStatus; label: string };

// Exact copy. The two "notChecked" rows are always shown: hiding them would make a
// tier-1 result look more complete than it is.
export const CHECK_ROWS: readonly CheckRowData[] = [
  { status: 'pass', label: 'Chip signature verified by Assert certifier' },
  { status: 'pass', label: 'Issued by a country we recognise' },
  { status: 'pass', label: 'Data not altered since issue' },
  { status: 'notChecked', label: 'Chip freshness not proven (no Active Authentication)' },
  { status: 'notChecked', label: "Does not prove you are the passport's holder" },
];

// Exact copy for a self-signed certificate (Settings > Testing): only the signature is real.
export const SELF_CHECK_ROWS: readonly CheckRowData[] = [
  { status: 'pass', label: 'Signed by your own wallet on this phone' },
  { status: 'notChecked', label: 'Not checked by a verification service' },
  { status: 'notChecked', label: 'DID not on the blockchain (local did:key)' },
  { status: 'notChecked', label: "Does not prove you are the passport's holder" },
];

const FIELD_LABELS: readonly (readonly [string, string])[] = [
  ['givenNames', 'Given names'],
  ['surname', 'Surname'],
  ['birthDate', 'Date of birth'],
  ['nationality', 'Nationality'],
  ['issuingState', 'Issuing state'],
  ['documentExpiry', 'Document expiry'],
];

export type FieldRow = { label: string; value: string };

/** Display rows for the fields the holder decrypted; absent fields are skipped, unknown ones are never shown. */
export function fieldRows(fields: Record<string, string>): FieldRow[] {
  return FIELD_LABELS.filter(([key]) => typeof fields[key] === 'string' && fields[key] !== '').map(([key, label]) => ({
    label,
    value: fields[key],
  }));
}

/** Serial numbers are base64 and long; the list shows the head only. */
export function shortSerial(serial: string): string {
  return serial.length <= 12 ? serial : `${serial.slice(0, 8)}…${serial.slice(-4)}`;
}
