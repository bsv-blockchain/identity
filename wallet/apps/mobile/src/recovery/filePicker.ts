import { Directory, File } from 'expo-file-system';
import { IdentityFileError, MAX_FILE_BYTES, parseFile } from './identityFile';

export async function chooseIdentityFile() {
  const picked = await File.pickFileAsync({});
  if (picked.canceled) return;
  const file = picked.result;
  if (!file.size || file.size > MAX_FILE_BYTES) throw new IdentityFileError('limit');
  const raw = await file.text();
  parseFile(raw);
  return raw;
}

// Only the encrypted payload ever reaches the OS file provider. Use a unique
// name and compare the bytes read back before reporting a successful export.
export async function saveIdentityFile(raw: string) {
  return writeIdentityFile(await Directory.pickDirectoryAsync(), raw);
}

export function backupName(raw: string) {
  const { id } = parseFile(raw);
  const day = new Date().toISOString().slice(0, 10);
  return 'Assert-' + day + '-' + id.slice(0, 20) + '.assert';
}

export async function writeIdentityFile(target: Directory, raw: string) {
  const file = target.createFile(backupName(raw), 'application/octet-stream');
  file.write(raw);
  if (await file.text() !== raw) throw new Error('Write incomplete');
  return file.name;
}

// Pass only ciphertext between onboarding and the authenticated route.
// No file contents or paths in deep links, router state or persistent storage.
let handoff: { raw: string; expires: number } | undefined;
export function offerFile(raw: string) {
  handoff = { raw, expires: Date.now() + 120000 };
}
export function takeFile() {
  const item = handoff;
  handoff = undefined;
  return item && item.expires > Date.now() ? item.raw : undefined;
}

export function fileMessage(e: unknown) {
  if (e instanceof IdentityFileError) {
    switch (e.reason) {
      case 'conflict': return 'Some records disagree. Nothing can be merged safely. Keep both copies and ask the issuer to check the original request.';
      case 'heldRemoval': return 'A backup marks a card on this phone as removed. Open the identity file to review it. Your card is still here.';
      case 'removed': return 'All certificates in this file were previously removed. They’ll stay removed.';
      case 'differentId': return 'These records belong to a different digital ID. Keep both files and check your old phone.';
      case 'review': return 'The records changed after your preview. Reopen this file to check the changes.';
      case 'empty': return 'There are no digital ID records or passport certificates to save yet. Keep your 24 words safe.';
      case 'history': return 'Your ID history needs a check. Keep both copies. Try the original identity file or contact your issuer.';
      case 'limit': return 'Choose a readable Assert identity file up to 512 KB.';
      case 'invalid': return 'We couldn’t verify the file. Check the original copy, wallet and network. Keep both phones.';
      case 'changed': return 'The phone locked or the screen closed. Check recovery progress and try again.';
    }
  }
  return 'Couldn’t open this file. Try a local copy from the original phone.';
}
