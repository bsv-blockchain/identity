import type { ParsedMrz } from 'expo-nfc-passport-reader';
// The parser on its own: the package entry also loads the native module, which this pure code
// (and its tests) must not need.
import { parseMrz } from 'expo-nfc-passport-reader/build/mrzParse';

/**
 * The code lines the camera read off the photo page, compared field by field with the ones the
 * chip returned (DG1). Opening the chip already proves the document number and both dates (the
 * key comes from them); this covers the rest, so a page and a chip that don't belong together are
 * noticed. The camera keeps no image; only these fields, in memory, until the certificate exists.
 *
 * A field the camera didn't see (a scan of the second line alone leaves the names empty) is not
 * compared, so it can't count as a mismatch. Names carry no check digit, so a mismatch there can
 * also be a misread.
 */
export type CodeLineField =
  | 'documentCode'
  | 'issuingState'
  | 'surname'
  | 'givenNames'
  | 'documentNumber'
  | 'nationality'
  | 'birthDate'
  | 'sex'
  | 'expiryDate'
  | 'personalNumber';

export type ScannedCodeLines = Record<Exclude<CodeLineField, 'personalNumber'>, string> & { personalNumber?: string };

export type CodeLineMatch = { compared: CodeLineField[]; mismatched: CodeLineField[] };

/** In the order they appear on the page. */
export const CODE_LINE_FIELDS: readonly CodeLineField[] = [
  'documentCode',
  'issuingState',
  'surname',
  'givenNames',
  'documentNumber',
  'nationality',
  'birthDate',
  'sex',
  'expiryDate',
  'personalNumber',
];

export function scannedCodeLines(p: ParsedMrz): ScannedCodeLines {
  return {
    documentCode: p.documentCode,
    issuingState: p.issuingState,
    surname: p.surname,
    givenNames: p.givenNames,
    documentNumber: p.bacKey.documentNo,
    nationality: p.nationality,
    birthDate: p.bacKey.birthDate,
    sex: p.sex,
    expiryDate: p.bacKey.expiryDate,
    ...(p.personalNumber !== undefined ? { personalNumber: p.personalNumber } : {}),
  };
}

/** `<` is filler; case and spacing don't count. */
const text = (v: string | undefined): string => (v ?? '').replace(/</g, ' ').trim().replace(/\s+/g, ' ').toUpperCase();

/**
 * Sex is M, F, or unspecified, which ICAO 9303 writes as `<` and newer passports as `X`. Android's
 * reader (jmrtd) also writes anything but M or F back as `<`, so both mean the same here.
 */
const norm = (field: CodeLineField, v: string | undefined): string => {
  const t = text(v);
  const unspecified = t === 'X' || (t === '' && (v ?? '').includes('<'));
  return field === 'sex' && unspecified ? 'X' : t;
};

/**
 * The chip's MRZ as either platform returns it: Android ends each 44-character line with a line
 * feed, iOS returns the 88 characters as one string.
 */
function chipLines(mrz: string): string {
  const compact = mrz.replace(/\s+/g, '');
  return compact.length === 88 ? `${compact.slice(0, 44)}\n${compact.slice(44)}` : mrz;
}

/** The fields of an MRZ as a chip returns it, or null when it can't be parsed. */
export function codeLinesOf(mrz: string): ScannedCodeLines | null {
  try {
    return scannedCodeLines(parseMrz(chipLines(mrz)));
  } catch {
    return null;
  }
}

/** Field by field, or null when the chip's code lines can't be parsed. */
export function compareCodeLines(scanned: ScannedCodeLines, chipMrz: string): CodeLineMatch | null {
  const chip = codeLinesOf(chipMrz);
  if (chip === null) return null;
  const compared = CODE_LINE_FIELDS.filter((f) => norm(f, scanned[f]) !== '');
  return { compared, mismatched: compared.filter((f) => norm(f, scanned[f]) !== norm(f, chip[f])) };
}
