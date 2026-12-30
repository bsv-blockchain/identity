import { router } from 'expo-router';
import { View } from 'react-native';
import { Group } from '@/components/Group';
import { Details } from '@/components/Section';
import { Eye, EyeOff, IdCard, KeyRound, ListChecks, ShieldCheck, Smartphone } from '@/components/icons';
import { Body } from '@/components/ui';
import { setDiscreet, useDiscreet } from '@/identity/discreet';
import { Choice, RecoveryPage } from '@/recovery/RecoveryUI';

export default function Privacy() {
  const hidden = useDiscreet();
  return <RecoveryPage title="Privacy" body="Choose what’s visible when you open Assert.">
    <Group>
      <Choice icon={hidden ? EyeOff : Eye} title={hidden ? 'Show card details' : 'Hide card details'}
        detail={hidden ? 'Hidden on Home and in Settings' : 'Visible on Home and in Settings'} onPress={() => void setDiscreet(!hidden)} />
      <Choice icon={ListChecks} title="Sharing history" detail="Review one-time decisions" onPress={() => router.push('/sharing-history')} />
    </Group>
    <View className="gap-2">
      <Details icon={Smartphone} title="On this phone">
        <Body>Your wallet keeps your keys and cards here. If you chose a passport photo, you can remove it in Settings. Hiding details doesn’t lock the wallet or hide them on other screens.</Body>
      </Details>
      <Details icon={KeyRound} title="In your saved file">
        <Body>Your encrypted file can include ID records, signed cards, past requests and removal history. Keep it separate from the 24 words that unlock it. Copies outside Assert stay where you saved them.</Body>
      </Details>
      <Details icon={IdCard} title="With a verification service">
        <Body>If you ask a service to issue your card, it sees the passport code lines and signed chip data. It keeps your wallet ID, card number and request status. Signing on this phone skips that service.</Body>
      </Details>
      <Details icon={Eye} title="In public">
        <Body>A digital ID published on the network leaves a permanent record. Others can link activity that uses the same ID. Your passport photo, name and recovery words aren’t published with it.</Body>
      </Details>
      <Details icon={ShieldCheck} title="When you show a card">
        <Body>Each live check needs your approval. The service can link both wallets. The other phone gets a one-time result. It can keep a copy of what it saw.</Body>
      </Details>
    </View>
  </RecoveryPage>;
}
