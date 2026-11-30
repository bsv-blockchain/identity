/**
 * MRZ issuing-state code (ICAO 9303-3, alpha-3 with `<` filler) → ISO 3166-1 alpha-2, as found in
 * the Document Signer certificate's C= attribute. Covers EU/EEA, GB, US, CH and the ICAO specimen
 * state. Germany is `D<<` in the MRZ.
 */
const ALPHA3_TO_ALPHA2: Record<string, string> = {
  // EU
  AUT: 'AT', BEL: 'BE', BGR: 'BG', HRV: 'HR', CYP: 'CY', CZE: 'CZ', DNK: 'DK', EST: 'EE', FIN: 'FI',
  FRA: 'FR', D: 'DE', DEU: 'DE', GRC: 'GR', HUN: 'HU', IRL: 'IE', ITA: 'IT', LVA: 'LV', LTU: 'LT',
  LUX: 'LU', MLT: 'MT', NLD: 'NL', POL: 'PL', PRT: 'PT', ROU: 'RO', SVK: 'SK', SVN: 'SI', ESP: 'ES',
  SWE: 'SE',
  // EEA
  ISL: 'IS', LIE: 'LI', NOR: 'NO',
  // Others
  GBR: 'GB', USA: 'US', CHE: 'CH',
  // ICAO 9303 specimen state "Utopia"
  UTO: 'UT'
}

/** Expected DS-cert country for an MRZ, or `undefined` when the issuing state is not mapped. */
export function expectedDsCountry(mrz: string): string | undefined {
  return ALPHA3_TO_ALPHA2[mrz.slice(2, 5).replace(/</g, '')]
}
