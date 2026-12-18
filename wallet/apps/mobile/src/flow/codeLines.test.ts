import { parseMrz } from 'expo-nfc-passport-reader/build/mrzParse';
import { describe, expect, it } from 'vitest';
import { compareCodeLines, scannedCodeLines } from './codeLines';

const LINE1 = 'P<UTOERIKSSON<<ANNA<MARIA<<<<<<<<<<<<<<<<<<<';
const LINE2 = 'L898902C36UTO7408122F1204159ZE184226B<<<<<10';
const ANDROID = `${LINE1}\n${LINE2}\n`; // jmrtd: each line LF-terminated
const IOS = LINE1 + LINE2; // NFCPassportReader: one 88-character string
const SCANNED = scannedCodeLines(parseMrz(`${LINE1}\n${LINE2}`));

describe('compareCodeLines', () => {
  it.each([
    ['Android', ANDROID],
    ['iOS', IOS],
  ])("matches the chip's code lines as %s returns them", (_, chip) => {
    const result = compareCodeLines(SCANNED, chip)!;
    expect(result.mismatched).toEqual([]);
    expect(result.compared).toEqual([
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
    ]);
  });

  it('names each field the page and the chip disagree on', () => {
    const chip = `${LINE1.replace('ERIKSSON', 'ERIKSSEN')}\n${LINE2.replace('UTO7408122F', 'UTO7408122M')}`;
    expect(compareCodeLines(SCANNED, chip)!.mismatched).toEqual(['surname', 'sex']);
  });

  it("skips fields the camera didn't see: an empty field is not a mismatch", () => {
    const lineTwoOnly = { ...SCANNED, surname: '', givenNames: '', personalNumber: undefined };
    const result = compareCodeLines(lineTwoOnly, ANDROID)!;
    expect(result.compared).not.toContain('surname');
    expect(result.compared).not.toContain('givenNames');
    expect(result.compared).not.toContain('personalNumber');
    expect(result.mismatched).toEqual([]);
  });

  it("reads sex X on the page and '<' from the chip as the same: Android's reader writes anything but M or F as '<'", () => {
    const page = { ...SCANNED, sex: 'X' };
    const chip = `${LINE1}\n${LINE2.replace('UTO7408122F', 'UTO7408122<')}`;
    const result = compareCodeLines(page, chip)!;
    expect(result.compared).toContain('sex');
    expect(result.mismatched).toEqual([]);
    expect(compareCodeLines({ ...SCANNED, sex: 'F' }, chip)!.mismatched).toEqual(['sex']);
  });

  it('compares regardless of case and spacing', () => {
    expect(compareCodeLines({ ...SCANNED, givenNames: ' anna  maria ' }, ANDROID)!.mismatched).toEqual([]);
  });

  it("gives no result when the chip's code lines can't be parsed", () => {
    expect(compareCodeLines(SCANNED, 'not an mrz')).toBeNull();
  });
});
