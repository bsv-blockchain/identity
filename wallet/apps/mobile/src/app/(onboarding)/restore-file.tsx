import { useState } from 'react';
import { RecoveryArt } from '@/recovery/RecoveryArt';
import { fileInfo } from '@/recovery/topics';
import { Body } from '@/components/ui';
import { InfoButton } from '@/components/InfoButton';
import { Group } from '@/components/Group';
import { IdCard, ShieldCheck } from '@/components/icons';
import { RecoveryPage } from '@/recovery/RecoveryUI';
import { PhraseEntry } from '@/recovery/PhraseEntry';
import { chooseIdentityFile, fileMessage } from '@/recovery/filePicker';

export default function RestoreFile() {
  const [file, setFile] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (file) return <PhraseEntry checkOnly={false} identityFile={file} onChangeFile={() => setFile(undefined)} />;
  return (
    <RecoveryPage guide title="Use your identity file" art={<RecoveryArt scene="file" />}
      body="Choose your saved file, then enter your 24 words in private. You need both to get your ID and cards back."
      primary={{ label: 'Choose identity file', busy, onPress: async () => {
        setBusy(true);
        setError(undefined);
        try { setFile(await chooseIdentityFile()); }
        catch (e) { setError(fileMessage(e)); }
        finally { setBusy(false); }
      } }}>
      <Group inset={46}>
        <InfoButton rowIcon={IdCard} {...fileInfo} />
        <InfoButton rowIcon={ShieldCheck} title="What happens next?"
          body="Assert checks that your words match the file. You can review the records before deciding what to add." />
      </Group>
      {error && <Body tone="error">{error}</Body>}
    </RecoveryPage>
  );
}
