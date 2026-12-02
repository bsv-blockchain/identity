// EAS Build hook (eas-build-pre-install): lets the build machine fetch the private
// expo-nfc-passport-reader, which the lockfile pins over git+ssh. Same rewrite as the PR check in
// .github/workflows/wallet-check.yml. READER_REPO_TOKEN is a secret in the EAS environment: a
// token with read access to bsv-blockchain/expo-nfc-passport-reader. Runs only on EAS.
import { execFileSync } from 'node:child_process';

if (process.env.EAS_BUILD !== 'true') process.exit(0);

const token = process.env.READER_REPO_TOKEN;
if (!token) {
  console.error('READER_REPO_TOKEN is not set in this EAS environment; the private passport reader cannot be installed.');
  process.exit(1);
}
const base = `https://x-access-token:${token}@github.com/`;
execFileSync('git', ['config', '--global', `url.${base}.insteadOf`, 'git@github.com:']);
execFileSync('git', ['config', '--global', '--add', `url.${base}.insteadOf`, 'ssh://git@github.com/']);
console.log('Private GitHub dependencies will be fetched over https.');
