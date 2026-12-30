import { withWalletJob } from '@/platform/wallet';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FACE_OUTCOME } from '@/certificate/detail';
import { StatusCard } from '@/components/StatusCard';
import { Illustration } from '@/components/welcome/slides';
import { OnboardingStep } from '@/components/OnboardingStep';
import { ScanFace } from '@/components/icons';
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
      <OnboardingStep icon={ScanFace} title="Face check unavailable"
        body="You can try a face check in a test build of Assert."
        primary={{ label: 'Go back', onPress: () => router.back() }} />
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

  if (phase.kind === 'consent') {
    return (
      <OnboardingStep icon={ScanFace} title="Try a face check"
        body="Follow the camera prompts to compare your face with your passport photo. Your phone keeps the result and deletes the selfie after the check. The selfie stays on this phone."
        info={{ title: 'What happens during the check?', body: 'You’ll blink, smile or turn your head. Your phone compares a picture from the last step with the photo from your passport chip. The test can make mistakes.' }}
        primary={{ label: 'Start face check', onPress: () => setPhase({ kind: 'live' }) }}
        secondary={{ label: 'Not now', onPress: () => router.back() }}>
        <StatusCard status="warning" title="Test only" text="This comparison hasn’t been calibrated. It won’t change your certificate level." />
      </OnboardingStep>
    );
  }

  if (phase.kind === 'comparing') {
    return <OnboardingStep back={false} icon={ScanFace} art={<Illustration scene="check" compact />}
      title="Comparing photos" body={phase.stage} />;
  }

  const retry = { label: 'Try again', onPress: () => setPhase({ kind: 'consent' }) };
  if (phase.kind === 'error') {
    return <OnboardingStep back={false} icon={ScanFace} art={<Illustration scene="paused" compact />}
      title="Face check paused" body={phase.message}
      primary={retry} secondary={{ label: 'Cancel', onPress: () => router.back() }} />;
  }

  const matched = phase.match === 'match';
  return (
    <OnboardingStep back={false} icon={ScanFace}
      title={phase.match === 'inconclusive' ? 'No clear result' : FACE_OUTCOME[phase.match].title}
      body={matched ? 'Your face matched the passport photo in this test. Your certificate level stays the same.'
        : 'Try again in even light with your whole face in view. This test doesn’t affect your certificate.'}
      info={{ title: 'Test details', body: `You completed the camera prompts. That alone doesn’t confirm a match. Your comparison score was ${phase.score.toFixed(2)}. This test hasn’t been calibrated.` }}
      primary={{ label: fromDocument ? 'Done' : 'Back to your passport', onPress: () => router.back() }}
      secondary={matched ? undefined : retry}
    />
  );
}
