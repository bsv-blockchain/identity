import { useState } from 'react';
import { Body } from '@/components/ui';
import { KeyRound, ShieldCheck } from '@/components/icons';
import { RecoveryPage, Tip } from '@/recovery/RecoveryUI';
import { PhraseEntry } from '@/recovery/PhraseEntry';
import { chooseIdentityFile, fileMessage } from '@/recovery/filePicker';

export default function RestoreFile() {
  const [file, setFile] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (file) return <PhraseEntry checkOnly={false} identityFile={file} />;
  return (
    <RecoveryPage title="Restore with an identity file"
      body="Choose the encrypted file you saved from Assert. Then enter your 24 words here in private."
      primary={{ label: 'Choose identity file', busy, onPress: async () => {
        setBusy(true);
        setError(undefined);
        try { setFile(await chooseIdentityFile()); }
        catch (e) { setError(fileMessage(e)); }
        finally { setBusy(false); }
      } }}>
      <Tip icon={KeyRound} title="You need both" body="The file holds identity records. Only your words can restore your wallet key." />
      <Tip icon={ShieldCheck} title="Check before restoring" body="Assert checks the file against your words before it sets up this phone. You’ll decide whether to add the records." />
      {error && <Body tone="error">{error}</Body>}
    </RecoveryPage>
  );
}
