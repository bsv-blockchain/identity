import { AuthFetch } from '@bsv/sdk';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { usePrivateScreen } from '@/backup/usePrivateScreen';
import { Sheet } from '@/components/Sheet';
import { ShieldQuestion } from '@/components/icons';
import { Body, Button, TextButton } from '@/components/ui';
import { chain } from '@/config';
import { listPassportCertificates } from '@/certificate/decrypt';
import { shortSerial } from '@/certificate/display';
import { requireCertifier } from '@/platform/certifierStore';
import { rememberWarning } from '@/platform/identityIntent';
import { withIdentityRecords } from '@/platform/wallet';
import { askIssuer, issuerLabels, type Action, type IssuerState } from './issuerStatus';
import { Tip } from './RecoveryUI';

export function IssuerPanel({ serial, issuer, unchecked, warning, onWarning }: {
  serial: string; issuer: string; unchecked: boolean; warning?: string; onWarning: (value?: string) => void;
}) {
  const [result, setResult] = useState<{ state: IssuerState; time: number }>();
  const [confirm, setConfirm] = useState<Action>();
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState(false);
  const running = useRef(false);
  const session = usePrivateScreen(() => { setConfirm(undefined); setResult(undefined); fail(false); });
  async function send(action: Action) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setConfirm(undefined);
    fail(false);
    setResult(undefined);
    const live = session();
    try {
      const state = await withIdentityRecords('Check with your issuer', live, async (wallet, _db, active) => {
        const target = await requireCertifier();
        const subject = (await wallet.getPublicKey({ identityKey: true })).publicKey;
        const held = (await listPassportCertificates(wallet)).find(c => c.serialNumber === serial);
        if (!held || held.subject !== subject || issuer === subject || target.identityKey !== issuer ||
            held.certifier !== issuer || !active()) throw new Error();
        const response = await askIssuer(new AuthFetch(wallet), target, chain(), serial, action);
        await rememberWarning(subject, serial, response);
        return response;
      });
      if (live()) {
        setResult({ state, time: Date.now() });
        if (state !== 'unknown') onWarning(state === 'issued' ? undefined : issuerLabels[state]);
      }
    } catch { if (live()) fail(true); }
    finally { running.current = false; setBusy(false); }
  }
  const state = result?.state;
  const message = state === 'replacement-requested' ? 'Contact the issuer to prove who you are and finish getting a new card.'
    : state === 'paused' ? 'Ask your issuer before using this card again.'
    : state === 'replaced' || state === 'revoked' ? 'Stop using this card.'
    : state === 'issued' ? 'Each service decides whether to accept this card.'
    : unchecked ? 'We can read the saved details, but can’t confirm who issued this card. Check with the issuer before using it.'
    : 'This phone can read the card. Only the issuer can say if it still works.';
  return <View className="gap-3 rounded-3xl bg-card p-5">
    <Tip icon={ShieldQuestion} title={state ? issuerLabels[state] : unchecked ? 'Issuer not confirmed' : 'Check with your issuer'}
      body={message} info={{ title: 'What can the issuer do?', body: 'A pause affects this card on every phone where services check with this issuer. Offline copies may still work. Your wallet key still works. Pausing a card won’t sign you out of apps or websites.\n\nOlder cards and some issuers don’t support these checks. If you can’t get an answer, contact the issuer directly.' }} />
    {warning && (!state || state === 'unknown') && <Body tone="error">Last warning · {warning}</Body>}
    {result && <Body tone="muted">Reply received {new Date(result.time).toLocaleString()}</Body>}
    {error && <Body tone="error">No confirmed reply. Check again or contact the issuer. A request may have gone through.</Body>}
    <Button label={result ? 'Check again' : 'Check card status'} variant="secondary" busy={busy} onPress={() => setConfirm('check')} />
    {state === 'issued' && <TextButton label="Pause this card" onPress={() => setConfirm('pause')} />}
    {(state === 'issued' || state === 'paused') && <TextButton label="Ask for a replacement" onPress={() => setConfirm('replace')} />}
    <Sheet open={!!confirm} onClose={() => setConfirm(undefined)}
      title={confirm === 'check' ? 'Ask the issuer?' : confirm === 'pause' ? 'Pause on all phones?' : 'Pause and ask for a new card?'}
      body={'Assert shares your wallet ID and card number ' + shortSerial(serial) + ' with its issuer.' +
        (confirm === 'check' ? ' Your passport details stay here.' : ' This affects every copy where services check with the issuer. Only the issuer can turn it back on. Your old wallet key still works.')}>
      <Button label={confirm === 'check' ? 'Check now' : confirm === 'pause' ? 'Pause card' : 'Pause and request'} onPress={() => confirm && void send(confirm)} />
      <TextButton label="Cancel" onPress={() => setConfirm(undefined)} />
    </Sheet>
  </View>;
}
