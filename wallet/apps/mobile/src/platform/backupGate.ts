import { useEffect, useState } from 'react';
import { BACKUP_CONFIRMED, getState, setState } from './secureStore';

/*
 * Whether the recovery phrase has been written down and checked. Not a gate on the app any more:
 * a new wallet opens home straight away ("try it first"), and only scanning a passport (and
 * everything after it, up to the DID on the BSV blockchain) waits for the backup. Home and
 * Settings show the reminder; src/backup/requireBackup.ts sends the user through it when needed.
 */

const listeners = new Set<(confirmed: boolean) => void>();

export async function backupConfirmed(): Promise<boolean> {
  const value = await getState(BACKUP_CONFIRMED);
  return value === '1' || value === 'restored';
}

export async function setBackupConfirmed(source: 'quiz' | 'restored' = 'quiz'): Promise<void> {
  await setState(BACKUP_CONFIRMED, source === 'quiz' ? '1' : 'restored');
  for (const l of listeners) l(true);
}

/** For deleting or replacing the wallet: the next one starts not backed up. */
export function notifyBackupReset(): void {
  for (const l of listeners) l(false);
}

/** The backup state, kept current: `null` while reading it, then updated when a backup is confirmed. */
export function useBackedUp(): boolean | null {
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    backupConfirmed().then(
      (v) => {
        if (live) setConfirmed(v);
      },
      () => {
        if (live) setConfirmed(false);
      },
    );
    const l = (v: boolean) => setConfirmed(v);
    listeners.add(l);
    return () => {
      live = false;
      listeners.delete(l);
    };
  }, []);
  return confirmed;
}
