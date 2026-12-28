import { withWalletJob } from '@/platform/wallet';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FACE_OUTCOME } from '@/certificate/detail';
import { StatusCard } from '@/components/StatusCard';
import { Steps } from '@/components/Steps';
import { Button, Screen, TextButton, Title } from '@/components/ui';
import { faceCheckEnabled } from '@/config';
import { compareFaces } from '@/face/faceCompare';
import { saveFaceCheck } from '@/face/faceCheckStore';
import type { MatchVerdict } from '@/face/faceEmbed';
import { discardFile } from '@/face/faceImage';
import { FaceLiveness, type LivenessResult } from '@/face/FaceLiveness';
import { getFlow, setFlow } from '@/flow/useFlowStore';
import { isoDate } from '@/identity/card';
import { loadCardPhoto } from '@/identity/photoChoice';

type Phase =
  | { kind: 'consent' }
  | { kind: 'live' }
  | { kind: 'comparing'; stage: string }
  | { kind: 'done'; match: MatchVerdict; score: number }
  | { kind: 'error'; message: string };

/**
 * The opt-in face check (dev and preview builds, src/face): an active liveness run, then the
 * live face compared with the passport photo, all on this phone. Opened from "Passport read"
 * (the chip photo just read; the result rides in the flow store until the certificate is issued)
 * or from the document screen with `?serial=` (the card photo kept with that certificate; the
 * result is saved straight away). Under flow/, so screenshots are blocked and the app switcher
 * snapshot is covered. The selfie and the aligned crops are deleted once compared.
 */
export default function FaceCheck() {
  const { serial } = useLocalSearchParams<{ serial?: string }>();
  const fromDocument = typeof serial === 'string' && serial !== '';
  const [phase, setPhase] = useState<Phase>({ kind: 'consent' });

  if (!faceCheckEnabled()) {
    return (
      <Screen back>
        <Title>Check it&apos;s you</Title>
        <StatusCard status="notChecked" title="Not in this build" text="The face check is only in test builds." />
      </Screen>
    );
  }

  async function compare(live: LivenessResult) {
    setPhase({ kind: 'comparing', stage: 'Getting your passport photo' });
    try {
      const read = getFlow().read;
      await withWalletJob(async () => {
        const passport = fromDocument ? await loadCardPhoto(decodeURIComponent(serial)) : (getFlow().read?.originalFacePhoto ?? null);
        if (passport === null) throw new Error('There is no passport photo on this phone to compare with.');
        const c = await compareFaces(passport, live.uri, (stage) => setPhase({ kind: 'comparing', stage }));
        if (fromDocument) {
          await saveFaceCheck({
            serial: decodeURIComponent(serial),
            liveness: 'passed',
            match: c.verdict,
            score: c.score,
            source: 'document',
            checkedAt: isoDate(new Date()),
          });
        } else if (getFlow().read === read) {
          setFlow({ faceCheck: { match: c.verdict, score: c.score } });
        }
        setPhase({ kind: 'done', match: c.verdict, score: c.score });
      });
    } catch (e) {
      setPhase({ kind: 'error', message: e instanceof Error ? e.message : 'The comparison failed.' });
    } finally {
      discardFile(live.uri);
    }
  }

  if (phase.kind === 'live') {
    return (
      <>
        <Stack.Screen options={{ gestureEnabled: false }} />
        <FaceLiveness onPassed={(r) => void compare(r)} onCancel={() => setPhase({ kind: 'consent' })} />
      </>
    );
  }

  return (
    <Screen back={phase.kind === 'consent'}>
      <Title>Check it&apos;s you</Title>
      {phase.kind === 'consent' && (
        <>
          <StatusCard
            status="warning"
            title="Test feature"
            text="Only in test builds. The match settings aren't calibrated yet, so treat the result as a demonstration. It changes nothing about your certificate's level."
          />
          <Steps
            title="How it works"
            steps={[
              'Look at the camera and follow the prompts: blink, smile or turn your head.',
              fromDocument
                ? 'Your face is compared with the passport photo kept on this phone.'
                : "Your face is compared with the photo from your passport's chip.",
              'Only the result is kept, with your certificate. No picture of you is kept or sent anywhere.',
            ]}
          />
          <Button label="Start" onPress={() => setPhase({ kind: 'live' })} />
          <TextButton label="Not now" onPress={() => router.back()} />
        </>
      )}
      {phase.kind === 'comparing' && <StatusCard status="working" title="Comparing with your passport photo" text={phase.stage} />}
      {phase.kind === 'done' && (
        <>
          <StatusCard status="pass" title="Liveness passed" text="A live face completed the challenges." />
          <StatusCard
            status={FACE_OUTCOME[phase.match].status}
            title={FACE_OUTCOME[phase.match].title}
            text={`${FACE_OUTCOME[phase.match].text} Checked on this phone.`}
            detail={`Score ${phase.score.toFixed(2)}`}
          />
          <Button label={fromDocument ? 'Done' : 'Back to your passport'} onPress={() => router.back()} />
        </>
      )}
      {phase.kind === 'error' && (
        <>
          <StatusCard status="fail" title="The face check didn't finish" text={phase.message} />
          <Button label="Try again" onPress={() => setPhase({ kind: 'consent' })} />
          <TextButton label="Cancel" onPress={() => router.back()} />
        </>
      )}
    </Screen>
  );
}
