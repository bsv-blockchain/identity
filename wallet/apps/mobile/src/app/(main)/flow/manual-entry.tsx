import { deriveBacCredentials, type BacKey } from 'expo-nfc-passport-reader';
import { router } from 'expo-router';
import { useState } from 'react';
import { Body, Button, Field, Screen, TextButton, Title } from '@/components/ui';
import { exitFlow } from '@/flow/exitFlow';
import { setFlow } from '@/flow/useFlowStore';


/** Fallback when the camera can't read the MRZ: the three values the chip key is made from. */
export default function ManualEntry() {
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
      <Body>Copy these exactly as printed on your document, below the photo.</Body>
      <Field label="Passport number" value={documentNo} onChangeText={setDocumentNo} placeholder="L898902C3" autoCapitalize="characters" autoCorrect={false} spellCheck={false} />
      <Field label="Date of birth" value={birthDate} onChangeText={setBirthDate} placeholder="YYYY-MM-DD" autoCapitalize="characters" autoCorrect={false} spellCheck={false} />
      <Field label="Expiry date" value={expiryDate} onChangeText={setExpiryDate} placeholder="YYYY-MM-DD" autoCapitalize="characters" autoCorrect={false} spellCheck={false} />
      {error !== null && <Body tone="error">{error}</Body>}
      <Button label="Continue" onPress={next} />
      <TextButton label="Scan with the camera instead" onPress={() => router.replace('/flow/scan')} />
      <TextButton label="Cancel" onPress={exitFlow} />
    </Screen>
  );
}
