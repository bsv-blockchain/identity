import { useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, View } from 'react-native';
import { useAndroidKeyboardInset } from '@/components/OnboardingStep';
import { Body, Field } from '@/components/ui';
import { RecoveryPage } from './RecoveryUI';

export function CardEntry({
  expected,
  back,
  busy,
  confirm,
  onContinue,
}: {
  expected?: string;
  back: () => void;
  busy: boolean;
  confirm: boolean;
  onContinue: (card: string) => void;
}) {
  const keyboard = useAndroidKeyboardInset();
  const [number, setNumber] = useState('');
  const [error, setError] = useState(false);
  function check() {
    Keyboard.dismiss();
    if (expected && number !== expected) {
      setError(true);
      return;
    }
    onContinue(number);
  }
  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, paddingBottom: keyboard }}>
      <RecoveryPage
        primary={{ label: 'Continue', disabled: number.length !== 8, busy, onPress: check }}
        practice
        back={back}
        title={confirm ? 'Check your card' : 'Find your sample card'}
        body="Enter the eight digits you wrote down. Never enter your recovery words here."
      >
        <View className="gap-4">
          <Field
            label="Sample card number"
            accessibilityLabel="Sample card number"
            inputMode="numeric"
            placeholder="0000  0000"
            autoComplete="off"
            maxLength={8}
            value={number}
            style={{ letterSpacing: 4, fontSize: 22 }}
            onChangeText={(v) => {
              setNumber(v.replace(/\D/g, ''));
              setError(false);
            }}
          />
          {error && <Body tone="error">That doesn’t match your sample card. Check the number and try again.</Body>}
        </View>
      </RecoveryPage>
    </KeyboardAvoidingView>
  );
}
