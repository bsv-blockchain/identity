import { describe, expect, it } from 'vitest';
import { CHECK_ROWS, SELF_CHECK_ROWS, fieldRows, shortSerial } from './display';

describe('CHECK_ROWS', () => {
  it('has the five rows verbatim, three passed and two not checked', () => {
    expect(CHECK_ROWS.map(r => [r.status, r.label])).toEqual([
      ['pass', 'Chip signature verified by Assert certifier'],
      ['pass', 'Issued by a country we recognise'],
      ['pass', 'Data not altered since issue'],
      ['notChecked', 'Chip freshness not proven (no Active Authentication)'],
      ['notChecked', "Does not prove you are the passport's holder"],
    ]);
  });
});

describe('SELF_CHECK_ROWS', () => {
  it('claims nothing a self-signed certificate did not get', () => {
    expect(SELF_CHECK_ROWS.map(r => [r.status, r.label])).toEqual([
      ['pass', 'Signed by your own wallet on this phone'],
      ['notChecked', 'Not checked by a verification service'],
      ['notChecked', 'DID not on the blockchain (local did:key)'],
      ['notChecked', "Does not prove you are the passport's holder"],
    ]);
  });
});

describe('fieldRows', () => {
  it('maps known fields in display order and drops everything else', () => {
    const rows = fieldRows({
      surname: 'ERIKSSON',
      givenNames: 'ANNA',
      holderDid: 'did:bsv:x',
      tier: '1',
      nationality: 'UTO',
    });
    expect(rows).toEqual([
      { label: 'Given names', value: 'ANNA' },
      { label: 'Surname', value: 'ERIKSSON' },
      { label: 'Nationality', value: 'UTO' },
    ]);
  });

  it('skips empty values', () => {
    expect(fieldRows({ givenNames: '' })).toEqual([]);
  });
});

describe('shortSerial', () => {
  it('keeps short serials and trims long ones', () => {
    expect(shortSerial('abc')).toBe('abc');
    expect(shortSerial('0123456789abcdefghij')).toBe('01234567…ghij');
  });
});
