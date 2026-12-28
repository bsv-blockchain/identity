import { useEffect, useState } from 'react';
import { BACKUP_CONFIRMED, getState, setState } from './secureStore';

/*
 * Whether the recovery phrase has been written down and checked. Not a gate on the app any more:
 * a new wallet opens home straight away ("try it first"), and only scanning a passport (and
 * everything after it, up to the DID on the BSV blockchain) waits for the backup. Home and
 * Settings show the reminder. The document layout also checks direct navigation.
 */

export type BackupStatus = 'restored' | 'quiz' | 'unchecked';
const listeners = new Set<(status: BackupStatus) => void>();

export async function backupStatus(): Promise<BackupStatus> {
  const value = await getState(BACKUP_CONFIRMED);
  return value === '1' ? 'quiz' : value === 'restored' ? 'restored' : 'unchecked';
}

export async function backupConfirmed(): Promise<boolean> {
  return await backupStatus() !== 'unchecked';
}

export async function setBackupConfirmed(source: 'quiz' | 'restored' = 'quiz'): Promise<void> {
  const value = source === 'quiz' ? '1' : 'restored';
  await setState(BACKUP_CONFIRMED, value);
  if (await getState(BACKUP_CONFIRMED) !== value) throw new Error('Backup status was not saved.');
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
