import { getRandomValues } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { toast } from '@/components/Toast';
import { Group } from '@/components/Group';
import {
  CheckCheck,
  CircleCheck,
  CreditCard,
  HandHeart,
  KeyRound,
  ShieldAlert,
  Smartphone,
  UserRoundPlus,
  UsersRound,
} from '@/components/icons';
import { Body, Spinner, TextButton } from '@/components/ui';
import { haptic } from '@/platform/haptics';
import { getState, setState, PRACTICE } from '@/platform/secureStore';
import { Choice, RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { PracticeScanner, QR, SampleCard } from '@/recovery/PracticeVisuals';
import {
  digits,
  encode,
  expired,
  format,
  lifetime,
  practiceDetail,
  removePracticeHelper,
  readReply,
  readRequest,
  type Practice,
  type Request,
} from '@/recovery/practice';
import { trialEnabled } from '@/config';
import { CardEntry } from '@/recovery/CardEntry';

const sample = () => digits(getRandomValues(new Uint32Array(1))[0]);

function newRequest(action: Request['action'], card: string): Request {
  return { action, card, check: sample(), until: Date.now() + lifetime };
}

type Stage =
  | { page: 'home' | 'help' | 'read' | 'enter' | 'done' }
  | { page: 'card' | 'confirm' | 'solo'; card: string; solo: boolean }
  | { page: 'show' | 'scan' | 'consent'; request: Request }
  | { page: 'reply'; request: Request; id: string }
  | { page: 'problem'; message: string; retry?: Stage; helping?: boolean };

export default function Contacts() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [stage, go] = useState<Stage>({ page: mode === 'help' ? 'help' : 'home' });
  const [reviewTime, setReviewTime] = useState(Date.now);
  const [data, setData] = useState<Practice>();
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const request = 'request' in stage ? stage.request : undefined;
  const isHelping = stage.page === 'read' || stage.page === 'consent' || stage.page === 'reply' || stage.page === 'help';
  useEffect(() => {
    let live = true;
    getState(PRACTICE)
      .then((raw) => {
        if (live) setData(raw ? (JSON.parse(raw) as Practice) : { helping: [] });
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  useEffect(() => {
    if (!request) return;
    const timeout = setTimeout(
      () => go({ page: 'problem', message: expired, helping: isHelping }),
      Math.max(0, request.until - Date.now())
    );
    return () => clearTimeout(timeout);
  }, [request, isHelping]);

  async function save(next: Practice, target: Stage) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    try {
      if (next !== data) await setState(PRACTICE, JSON.stringify(next));
      if (stage.page === 'scan' && stage.request.action === 'invite') toast('Practice contact paired');
      if (next.mine?.last && next.mine.last > reviewTime) setReviewTime(next.mine.last);
      setData(next);
      void haptic.success();
      go(target);
    } catch {
      go({ page: 'problem', helping: isHelping, message: 'Couldn’t save practice on this phone. Check that you have a screen lock and try again.' });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  const exit = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const home = () => {
    if (!saving.current) go({ page: 'home' });
  };
  const help = () => go({ page: 'help' });
  const start = (solo: boolean) => go({ page: 'card', card: sample(), solo });
  const ask = (action: Request['action'], card: string) =>
    go({
      page: 'show',
      request: newRequest(action, card),
    });
  const common = { practice: true, back: home };
  if (failed)
    return (
      <RecoveryPage
        practice
        title="Practice unavailable"
        body="Couldn’t open the sample cards on this phone."
        primary={{
          label: 'Try again',
          onPress: () => {
            setFailed(false);
            retry((n) => n + 1);
          },
        }}
      />
    );
  if (!data)
    return (
      <View className="flex-1 justify-center bg-background">
        <Spinner />
      </View>
    );

  const { mine, helping } = data;
  function forget(next: Practice, action: 'reset' | 'remove' | 'leave') {
    const title = {
      reset: 'Reset your practice plan?',
      remove: 'Remove this practice contact?',
      leave: 'Stop helping with this card?',
    };
    Alert.alert(title[action], 'This only clears the sample data here. Other phones keep their own copies. Nobody is notified.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: action === 'reset' ? 'Reset' : 'Remove',
        style: 'destructive',
        onPress: () => void save(next, { page: action === 'leave' ? 'help' : 'home' }),
      },
    ]);
  }

  switch (stage.page) {
    case 'home':
      return (
        <RecoveryPage
          key="home"
          practice
          title="Recovery contacts"
          body={
            mine
              ? mine.helpers.length === 0
                ? 'Card checked. Now meet someone you trust and pair your phones for practice.'
                : 'This is a practice plan. You still need your 24 words to restore your key if this phone is lost.'
              : 'What would you still have if you lost your phone? Try a sample card with either of two trusted people. Only your 24 words can restore your wallet key.'
          }
          primary={
            mine
              ? {
                  label: mine.helpers.length ? 'Practice recovery' : 'Invite a contact',
                  onPress: () => (mine.helpers.length ? go({ page: 'enter' }) : ask('invite', mine.card)),
                }
              : { label: 'Set up with someone', onPress: () => start(false) }
          }
          secondary={
            mine
              ? { label: 'Reset practice plan', onPress: () => forget({ helping }, 'reset') }
              : { label: 'Try it on my own', onPress: () => start(true) }
          }
        >
          <Body tone="muted">{mine
            ? 'Choose people you can reach separately without this phone. Practice with each one every year and after a phone change.'
            : 'Keep your written words somewhere separate from your phone. Never give them to a helper. The sample card can’t open your wallet.'}</Body>
          {mine ? (
            <Group
              title="Your practice plan"
              footer={
                mine.last
                  ? 'Last practice · ' + new Date(mine.last).toLocaleDateString()
                  : 'No recovery practice completed on this phone yet.'
              }
            >
              <Choice
                icon={CreditCard}
                title={'Card ending in ' + mine.card.slice(-4)}
                detail="View your sample number"
                onPress={() => go({ page: 'card', card: mine.card, solo: false })}
              />
              {mine.helpers.map((id) => (
                <Choice
                  key={id}
                  icon={CircleCheck}
                  title={'Contact · ' + id.slice(-4)}
                  detail={practiceDetail(mine.practiced?.[id], reviewTime)}
                  value="Remove"
                  onPress={() =>
                    forget(
                      { helping, mine: removePracticeHelper(mine, id) },
                      'remove'
                    )
                  }
                />
              ))}
              {mine.helpers.length === 1 && (
                <Choice
                  icon={UserRoundPlus}
                  title="Invite a second person"
                  detail="Either person can help with your card."
                  onPress={() => ask('invite', mine.card)}
                />
              )}
            </Group>
          ) : (
            <SampleCard />
          )}
          <Group>
            {trialEnabled() && <Choice icon={ShieldAlert} title="Assisted recovery trial" detail="Test a disposable key on three phones" onPress={() => router.push('/(onboarding)/assisted-trial')} />}
            {!mine && (
              <Choice
                icon={CreditCard}
                title="I have a sample card"
                detail="Practice on a replacement phone"
                onPress={() => go({ page: 'enter' })}
              />
            )}
            <Choice
              icon={HandHeart}
              title="Help someone"
              value={helping.length ? String(helping.length) : undefined}
              onPress={help}
            />
          </Group>
        </RecoveryPage>
      );
    case 'card': {
      const existing = mine?.card === stage.card;
      return (
        <RecoveryPage
          key="card"
          {...common}
          title={existing ? 'Your sample card' : 'Keep the card separate'}
          body="Imagine your phone is gone. Where could you still find this card? Write the sample number on paper and keep it away from your phone and recovery words."
          primary={{
            label: existing ? 'Done' : 'I’ve written it down',
            onPress: () => (existing ? home() : go({ ...stage, page: 'confirm' })),
          }}
        >
          <SampleCard number={stage.card} />
          <Tip
            icon={ShieldAlert}
            title="Keep it private"
            body="In this design, both contacts together still need your card. Someone who steals it and fools one contact could get in."
          />
        </RecoveryPage>
      );
    }
    case 'confirm':
    case 'enter': {
      const confirm = stage.page === 'confirm';
      return (
        <CardEntry
          expected={confirm ? stage.card : mine?.card}
          back={() => (confirm ? go({ ...stage, page: 'card' }) : home())}
          busy={busy}
          confirm={confirm}
          onContinue={(card) => {
            if (!confirm) ask('practice', card);
            else if (stage.solo) go({ ...stage, page: 'solo' });
            else void save({ helping, mine: { card, helpers: [] } }, { page: 'home' });
          }}
        />
      );
    }
    case 'solo':
      return (
        <RecoveryPage
          key="solo"
          {...common}
          title="Who could help?"
          body="Imagine your first contact is away. You’ve found the card. Choose how you’d ask for help."
          secondary={{ label: 'End practice', onPress: home }}
        >
          <Group>
            <Choice
              icon={Smartphone}
              title="Send a screenshot"
              detail="Ask for approval by message"
              onPress={() =>
                go({
                  page: 'problem',
                  message:
                    'A forwarded image could be from another phone. Meet in person and check the request on the phone you’ll use.',
                  retry: stage,
                })
              }
            />
            <Choice
              icon={UsersRound}
              title="Meet the second contact"
              detail="Compare both phones in person"
              onPress={() => go({ page: 'done' })}
            />
            <Choice
              icon={KeyRound}
              title="Share my 24 words"
              onPress={() =>
                go({
                  page: 'problem',
                  message: 'Anyone with the words can restore your key. Never give them to a helper.',
                  retry: stage,
                })
              }
            />
          </Group>
        </RecoveryPage>
      );
    case 'show': {
      const invite = stage.request.action === 'invite';
      return (
        <RecoveryPage
          key="show"
          {...common}
          title={invite ? 'Invite someone nearby' : 'Meet your helper'}
          body={
            invite
              ? 'Pick someone who knows you well and can say no under pressure. Ask them to choose Restore or help → Help someone, then scan here.'
              : 'Ask a paired contact to open Help someone and scan here. Never share your recovery words.'
          }
          primary={{ label: 'Scan their reply', onPress: () => go({ ...stage, page: 'scan' }) }}
          secondary={{ label: 'Cancel request', onPress: home }}
        >
          <QR value={encode(stage.request)} />
          <CheckNumber request={stage.request} />
        </RecoveryPage>
      );
    }
    case 'help':
      return (
        <RecoveryPage
          key="help"
          practice
          back={mode === 'help' ? exit : home}
          title="Help someone"
          body="Meet in person. Scan the code on their phone, then decide if you want to help. You don’t need a wallet."
          primary={{ label: 'Scan their code', onPress: () => go({ page: 'read' }) }}
          secondary={{ label: 'Cancel', onPress: mode === 'help' ? exit : home }}
        >
          <Tip
            icon={ShieldAlert}
            title="Only scan a live request"
            body="Decline screenshots, messages or unexpected calls. Never ask for their card or recovery words."
          />
          {helping.length > 0 && (
            <Group title="Cards you help with" footer="Select a card to stop helping on this phone.">
              {helping.map((h) => (
                <Choice
                  key={h.card}
                  icon={HandHeart}
                  title={'Sample card · ' + h.card.slice(-4)}
                  detail={'Your contact number · ' + h.id.slice(-4)}
                  onPress={() => forget({ ...data, helping: helping.filter((item) => item !== h) }, 'leave')}
                />
              ))}
            </Group>
          )}
        </RecoveryPage>
      );
    case 'read':
    case 'scan': {
      const reply = stage.page === 'scan';
      return (
        <RecoveryPage
          key="scanner"
          practice
          back={() => (reply ? go({ ...stage, page: 'show' }) : help())}
          title={reply ? 'Scan their reply' : 'Scan their request'}
          body="Center the QR code on the other phone in the frame."
          secondary={{ label: 'Cancel', onPress: reply ? home : help }}
        >
          <PracticeScanner
            onScan={(raw) => {
              const result = reply ? readReply(raw, stage.request, data, Date.now()) : readRequest(raw, data, Date.now());
              if (typeof result === 'string') {
                void haptic.error();
                go({ page: 'problem', message: result, helping: !reply, retry: result === expired && reply ? undefined : stage });
              } else if ('next' in result) {
                void save(result.next, { page: stage.page === 'scan' && stage.request.action === 'invite' ? 'home' : 'done' });
              } else go({ page: 'consent', request: result });
            }}
          />
          {reply && <TextButton label="Show my code again" onPress={() => go({ ...stage, page: 'show' })} />}
        </RecoveryPage>
      );
    }
    case 'consent': {
      const invite = stage.request.action === 'invite';
      return (
        <RecoveryPage
          key="consent"
          practice
          back={help}
          title={invite ? 'Be a practice contact?' : 'Help them practice?'}
          body={
            invite
              ? 'This phone will remember the sample number. You can remove it in Help someone. Changing phones means pairing again.'
              : 'You paired with this sample card before. This reply only completes a practice run.'
          }
          primary={{
            label: 'The numbers match',
            busy,
            onPress: () => {
              if (stage.request.until <= Date.now()) {
                go({ page: 'problem', message: expired, helping: true });
                return;
              }
              const card = stage.request.card;
              const previous = helping.find((h) => h.card === card);
              const id = previous?.id ?? sample();
              void save(previous ? data : { ...data, helping: [...helping, { card, id }] }, {
                page: 'reply',
                request: stage.request,
                id,
              });
            },
          }}
          secondary={{ label: 'Decline', onPress: help, disabled: busy }}
        >
          <CheckNumber request={stage.request} />
          <Tip
            icon={CheckCheck}
            title="Do you recognize them?"
            body="Only continue if they’re here, you can see both screens and they’re using their own phone."
          />
        </RecoveryPage>
      );
    }
    case 'reply':
      return (
        <RecoveryPage
          key="reply"
          practice
          back={help}
          title="Show them your reply"
          body="Ask them to tap Scan their reply and point their phone here. Wait until they see confirmation."
          primary={{ label: 'Done', onPress: help }}
        >
          <QR value={encode(stage.request, stage.id)} />
          <Body tone="muted">Your contact number ends in {stage.id.slice(-4)}. No wallet data was shared.</Body>
        </RecoveryPage>
      );
    case 'problem': {
      const leave = stage.helping ? help : home;
      const retryStage = stage.retry;
      return (
        <RecoveryPage
          key="problem"
          practice
          back={leave}
          title="Practice paused"
          body={stage.message}
          primary={retryStage
            ? { label: 'Try again', onPress: () => go(retryStage) }
            : { label: stage.helping ? 'Back to helping' : 'Back to contacts', onPress: leave }}
          secondary={retryStage ? { label: 'End practice', onPress: leave } : undefined}
        />
      );
    }
    case 'done':
      return (
        <RecoveryPage
          key="done"
          {...common}
          title="Practice complete"
          body="Your wallet hasn’t changed. This exercise used sample data and didn’t create a backup."
          art={<CircleCheck className="text-bolt" size={60} strokeWidth={1.5} />}
          primary={{ label: 'Done', onPress: home }}
        >
          <Tip
            icon={KeyRound}
            title="Keep your 24 words safe"
            body="You still need them to restore your key if you lose this phone. Neither a sample card nor a contact can do that today."
          />
        </RecoveryPage>
      );
  }
}

function CheckNumber({ request }: { request: Request }) {
  return (
    <View className="items-center gap-1">
      <Text className="text-footnote text-muted-foreground">Compare on both phones</Text>
      <Text className="text-title font-semibold text-foreground" accessibilityLabel={request.check.split('').join(' ')}>
        {format(request.check)}
      </Text>
      <Text className="text-footnote text-muted-foreground">Expires at {new Date(request.until).toLocaleTimeString()}</Text>
    </View>
  );
}
