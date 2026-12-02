// EAS Workflows submit hook (after_checkout), from bsv-blockchain/bsv-ticker: writes the App
// Store Connect API key from the EAS production secret ASC_API_KEY_P8 to the ignored file that
// eas.json's submit.production.ios.ascApiKeyPath names. iOS only for now: there is no Google
// Play app, so Android is built for testers but not submitted.
import { mkdirSync, writeFileSync } from 'node:fs';

const platform = process.argv[2];
const settings = {
  ios: ['ASC_API_KEY_P8', 'AuthKey.p8'],
};
if (!settings[platform]) throw new Error('Expected ios');
const [variable, filename] = settings[platform];
const value = process.env[variable];
if (!value) throw new Error(`Missing EAS production secret ${variable}`);
mkdirSync('.eas/credentials', { recursive: true, mode: 0o700 });
writeFileSync(`.eas/credentials/${filename}`, value, { mode: 0o600 });
