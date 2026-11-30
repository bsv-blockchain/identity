import { deriveBacCredentials, type BacKey } from 'expo-nfc-passport-reader';
import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';
import { Body, Button, Screen, TextButton, Title, useTheme } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { setFlow } from '@/flow/useFlowStore';

function Field({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  const t = useTheme();
  return (
    <>
      <Body>{label}</Body>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={t.onSurfaceMuted}
        autoCapitalize="characters"
        autoCorrect={false}
        spellCheck={false}
        style={{
          fontFamily: 'Chillax',
          fontSize: 17,
          color: t.onSurface,
          backgroundColor: t.surface,
          borderColor: t.border,
          borderWidth: 1,
          borderRadius: 12,
          padding: 12,
        }}
      />
    </>
  );
}

/** Fallback when the camera can't read the MRZ: the three values the chip key is made from. */
export default function ManualEntry() {
  const t = useTheme();
  const [documentNo, setDocumentNo] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  function next() {
    const bacKey: BacKey = { documentNo: documentNo.trim(), birthDate: birthDate.trim(), expiryDate: expiryDate.trim() };
    try {
      deriveBacCredentials(bacKey); // same validation the reader applies
    } catch {
      setError('Check the passport number and that both dates are written as YYYY-MM-DD.');
      return;
    }
    setFlow({ bacKey, read: null, sponsored: null, did: null });
    router.replace('/flow/chip');
  }

  return (
    <Screen>
      <Title>Enter passport details</Title>
      <Body>Copy these exactly as printed on your passport photo page.</Body>
      <Field label="Passport number" value={documentNo} onChange={setDocumentNo} placeholder="L898902C3" />
      <Field label="Date of birth" value={birthDate} onChange={setBirthDate} placeholder="YYYY-MM-DD" />
      <Field label="Expiry date" value={expiryDate} onChange={setExpiryDate} placeholder="YYYY-MM-DD" />
      {error !== null && <Body color={t.error}>{error}</Body>}
      <Button label="Continue" onPress={next} />
      <TextButton label="Scan with the camera instead" onPress={() => router.replace('/flow/scan')} />
      <TextButton label="Cancel" onPress={exitFlow} />
    </Screen>
  );
}
