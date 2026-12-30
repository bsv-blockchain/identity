import { useEffect, useState } from 'react';
import { chain } from '../config';
import * as SecureStore from 'expo-secure-store';
import { BACKUP_CONFIRMED, ROOT_KEY_PRESENT, markerOptions, getState, setState } from './secureStore';

/*
 * Whether the recovery phrase has been written down and checked. Not a gate on the app any more:
 * a new wallet opens home straight away ("try it first"), and only scanning a passport (and
 * everything after it, up to the DID on the BSV blockchain) waits for the backup. Home and
 * Settings show the reminder. The document layout also checks direct navigation.
 */

export type BackupStatus = 'restored' | 'quiz' | 'unchecked';
const listeners = new Set<(status: BackupStatus) => void>();

// A legacy boolean cannot establish which wallet was checked. Ask for
// another quiz rather than silently attaching it to the current identity.
async function owner() {
  const marker = await SecureStore.getItemAsync(ROOT_KEY_PRESENT, markerOptions);
  const restored = await getState('assert.restoredIdentity');
  if (!marker || !/^0[23][a-f0-9]{64}$/.test(marker) || (restored !== null && restored !== marker)) return null;
  return { binding: chain() + ':' + marker, restored: restored === marker };
}

export async function backupStatus(): Promise<BackupStatus> {
  const value = await getState(BACKUP_CONFIRMED);
  if (!value) return 'unchecked';
  const current = await owner();
  if (!current) return 'unchecked';
  if (value === 'quiz:' + current.binding) return 'quiz';
  return current.restored && value === 'restored:' + current.binding ? 'restored' : 'unchecked';
}

export async function backupConfirmed(): Promise<boolean> {
  return await backupStatus() !== 'unchecked';
}

export async function setBackupConfirmed(source: 'quiz' | 'restored' = 'quiz'): Promise<void> {
  const current = await owner();
  if (!current || (source === 'restored' && !current.restored)) throw new Error('Check the wallet identity first.');
  await setState(BACKUP_CONFIRMED, source + ':' + current.binding);
  if (await backupStatus() !== source) throw new Error('Backup status was not saved.');
  for (const listener of listeners) listener(source);
}

export function notifyBackupReset(): void {
  for (const listener of listeners) listener('unchecked');
}

export function useBackupStatus(): BackupStatus | null {
  const [status, setStatus] = useState<BackupStatus | null>(null);
  useEffect(() => {
    let waiting = true;
    const update = (value: BackupStatus) => {
      waiting = false;
      setStatus(value);
    };
    listeners.add(update);
    void backupStatus().catch(() => 'unchecked' as const).then(value => {
      if (waiting) update(value);
    });
    return () => {
      waiting = false;
      listeners.delete(update);
    };
  }, []);
  return status;
}

export function useBackedUp(): boolean | null {
  const status = useBackupStatus();
  return status === null ? null : status !== 'unchecked';
}
