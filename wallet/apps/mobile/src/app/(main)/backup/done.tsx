import { router } from 'expo-router';
import { useState } from 'react';
import { setAfterBackup, takeAfterBackup } from '@/backup/session';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { Button, Screen, TextButton } from '@/components/ui';

/** The backup is confirmed. If scanning asked for it, the button carries on with the scan. */
export default function Done() {
  // Read once: home takes it again after the modal closes and starts the scan.
  const [after] = useState(() => {
    const next = takeAfterBackup();
    setAfterBackup(next);
    return next;
  });

  return (
    <Screen
      title="Three words checked"
      body="Keep the paper away from your phone. You can check all 24 words in Recovery at any time."
      art={<RecoveryArt scene="ready" />}
      footer={
        <>
          <Button size="lg" label={after === 'scan' ? 'Scan a document' : 'Done'} onPress={() => router.dismissTo('/')} />
          {after !== 'scan' && <TextButton tone="quiet" label="Check all 24 words" onPress={() => router.dismissTo('/check-backup')} />}
        </>
      }
    />
  );
}
