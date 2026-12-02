// EAS Workflows submit hook (after_checkout), from bsv-blockchain/bsv-ticker: writes the App
// Store Connect API key from the EAS production secret ASC_API_KEY_P8 to the ignored file that
// eas.json's submit.production.ios.ascApiKeyPath names. iOS only for now: there is no Google
// Play app, so Android is built for testers but not submitted.
import { mkdirSync, writeFileSync } from 'node:fs';

if (process.argv[2] !== 'ios') throw new Error('Expected ios');
// Read by name: Expo's lint forbids dynamic process.env access.
const value = process.env.ASC_API_KEY_P8;
if (!value) throw new Error('Missing EAS production secret ASC_API_KEY_P8');
mkdirSync('.eas/credentials', { recursive: true, mode: 0o700 });
writeFileSync('.eas/credentials/AuthKey.p8', value, { mode: 0o600 });
