import { router } from 'expo-router';
import { useState } from 'react';
import { Group } from '@/components/Group';
import { Sheet } from '@/components/Sheet';
import { Button, TextButton, Body } from '@/components/ui';
import { IdCard, KeyRound, ShieldAlert } from '@/components/icons';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { walletPresent } from '@/platform/wallet';

export default function StartOver() {
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  async function create() {
    setChecking(true);
    try {
      if (await walletPresent()) {
        setError(true);
        return;
      }
      setConfirm(false);
      router.replace('/(onboarding)/create-wallet');
    } catch {
      setError(true);
    } finally {
      setChecking(false);
    }
  }
  return (
    <RecoveryPage
      title="Starting fresh"
      body="Check any trusted spare phone and your offline backup before starting again. Keep any working device intact. Without access to either, nobody can restore your key. Practice contacts only have sample data."
      primary={{ label: 'Start a new wallet', onPress: () => setConfirm(true) }}
      secondary={{ label: 'Try another way', onPress: () => router.back() }}
    >
      <Tip
        icon={KeyRound}
        title="Save a new recovery phrase"
        body="Keep the new words away from the phone and check them in Settings. A new key won’t stop anyone using the old one."
      />
      <Tip
        icon={IdCard}
        title="Ask about replacement credentials"
        body="If your passport is missing, get a replacement first. Contact your issuer and each service separately. Scanning again won’t reconnect your old accounts."
      />
      <Group>
        <Choice icon={IdCard} title="How to replace credentials" onPress={() => router.push('/(onboarding)/replacement-help')} />
        <Choice icon={ShieldAlert} title="My phone was stolen" onPress={() => router.push('/(onboarding)/stolen')} />
      </Group>
      <Sheet
        open={confirm}
        onClose={() => !checking && setConfirm(false)}
        title="Create a separate wallet?"
        body="Your previous digital ID, certificates and accounts won’t transfer. Some accounts may be lost permanently."
      >
        {error && (
          <Body tone="error">We can’t confirm this phone is empty. Check for an existing wallet before starting over.</Body>
        )}
        <Button size="lg" label="Create new wallet" busy={checking} onPress={() => void create()} />
        <TextButton tone="quiet" disabled={checking} label="Cancel" onPress={() => setConfirm(false)} />
      </Sheet>
    </RecoveryPage>
  );
}
