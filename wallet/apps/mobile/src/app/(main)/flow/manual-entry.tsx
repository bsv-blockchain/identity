import { deriveBacCredentials, type BacKey } from 'expo-nfc-passport-reader';
import { router } from 'expo-router';
import { useState } from 'react';
import { FlowSteps } from '@/components/flow/FlowSteps';
import { Keyboard } from '@/components/icons';
import { OnboardingStep } from '@/components/OnboardingStep';
import { Body, Field } from '@/components/ui';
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
    <OnboardingStep
      icon={Keyboard}
      progress={<FlowSteps current={0} />}
      title="Enter passport details"
      body="Copy these exactly as printed on your document, below the photo."
      primary={{ label: 'Continue', onPress: next, disabled: documentNo.trim() === '' || birthDate.trim() === '' || expiryDate.trim() === '' }}
      secondary={{ label: 'Scan with the camera instead', onPress: () => router.replace('/flow/scan') }}
    >
      <Field label="Passport number" value={documentNo} onChangeText={setDocumentNo} placeholder="L898902C3" autoCapitalize="characters" autoCorrect={false} spellCheck={false} />
      <Field label="Date of birth" value={birthDate} onChangeText={setBirthDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" autoCorrect={false} spellCheck={false} />
      <Field label="Expiry date" value={expiryDate} onChangeText={setExpiryDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" autoCorrect={false} spellCheck={false} />
      {error !== null && <Body tone="error">{error}</Body>}
    </OnboardingStep>
  );
}
