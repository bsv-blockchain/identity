import { InfoButton } from '@/components/InfoButton';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, View } from 'react-native';
import { Body, Button, Field, Screen, Segmented, Title } from '@/components/ui';
import { certifierLabel, certifierUrlProblem, type Certifier } from '@/issuer/certifierChoice';
import { fetchCertifierKey } from '@/issuer/mode';
import { loadCertifier, saveCertifier } from '@/platform/certifierStore';

type Kind = 'none' | 'certifier';

/**
 * Settings > Testing > Certifier: none (certificates are self-signed), or a certifier the tester
 * runs, such as services/certifier behind their own HTTPS tunnel. Its identity key is read from
 * /health and shown for the tester to check against the key the certifier logged at startup.
 */
export default function CertifierScreen() {
  const [current, setCurrent] = useState<Certifier | null | undefined>(undefined);
  const [kind, setKind] = useState<Kind>('none');
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadCertifier().then((c) => {
      setCurrent(c);
      setKind(c === null ? 'none' : 'certifier');
      setUrl(c?.url ?? '');
    });
  }, []);

  const save = async () => {
    if (current === undefined) return;
    if (kind === 'none') {
      await saveCertifier(null);
      router.back();
      return;
    }
    const address = url.trim().replace(/\/+$/, '');
    const problem = certifierUrlProblem(address);
    if (problem !== null) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    const identityKey = await fetchCertifierKey(address);
    setBusy(false);
    if (identityKey === null) {
      setError(`No certifier answered at ${new URL(address).host}. Check it's running, the tunnel is up and the address is right.`);
      return;
    }
    const next = { url: address, identityKey };
    if (current !== null && current.url === next.url && current.identityKey === next.identityKey) {
      router.back();
      return;
    }
    Alert.alert(
      'Use this certifier?',
      `${certifierLabel(next)} reports the identity key:\n\n${identityKey}\n\nCheck it matches the key the certifier logged when it started (server.started).`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Use it',
          onPress: () => {
            void saveCertifier(next).then(() => router.back());
          },
        },
      ]
    );
  };

  return (
    <Screen back>
      <View className="gap-2">
        <Title>Certifier</Title>
        <Body tone="muted">
          Choose who checks your passport. With “None”, your phone signs the certificate and keeps your details here.
        </Body>
      </View>

      <Segmented
        options={[
          { value: 'none', label: 'None' },
          { value: 'certifier', label: 'My certifier' },
        ]}
        value={kind}
        onChange={(v) => {
          setKind(v);
          setError(null);
        }}
      />

      {kind === 'certifier' && (
        <View className="gap-2">
          <Field
            label="Certifier address"
            value={url}
            onChangeText={(v) => {
              setUrl(v);
              setError(null);
            }}
            placeholder="https://certifier.example.com"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            inputMode="url"
          />
          <Body tone="muted">
            This service receives your passport details. Only use your own service on the test network. Keep the connection encrypted all the way to your computer.
          </Body>
          <InfoButton showTitle title="How to connect safely" body="Use a public HTTPS address. If you use a tunnel, make sure HTTPS ends on your own machine. Anyone who decrypts traffic along the way could read your passport details. Check the identity key against your server’s startup log before saving." />
        </View>
      )}

      {error !== null && <Body tone="error">{error}</Body>}

      <Button label="Save" onPress={() => void save()} busy={busy} disabled={current === undefined} />
    </Screen>
  );
}
