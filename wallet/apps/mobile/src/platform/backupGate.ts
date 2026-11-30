import { useEffect, useState } from 'react';
import { BACKUP_CONFIRMED, getState, setState } from './secureStore';

export async function backupConfirmed(): Promise<boolean> {
  return (await getState(BACKUP_CONFIRMED)) === '1';
}

export function setBackupConfirmed(): Promise<void> {
  return setState(BACKUP_CONFIRMED, '1');
}

/**
 * Gate for anything past onboarding (DID creation onward). `null` while
 * reading the flag; a screen renders nothing until it is `true` and sends the
 * user to onboarding on `false`.
 */
export function useBackupGate(): boolean | null {
  const [confirmed, setConfirmed] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    backupConfirmed().then(
      (v) => { if (live) setConfirmed(v); },
      () => { if (live) setConfirmed(false); },
    );
    return () => { live = false; };
  }, []);
  return confirmed;
}
