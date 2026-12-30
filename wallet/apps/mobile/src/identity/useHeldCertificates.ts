import { issuerWarnings } from '@/platform/identityIntent';
import { digest } from '@/recovery/identityFile';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { withWalletSession } from '@/platform/wallet';
import { knownCertifierKeys, loadCertifier } from '@/platform/certifierStore';
import { collectCards, waitForCards, type Collection, type Held } from './home';
import { loadCardPhoto } from './photoChoice';

export function useHeldCertificates(attempt = 0) {
  const [listing, setListing] = useState<Collection | 'failed' | null>(null);
  useFocusEffect(useCallback(() => {
    let live = true;
    setListing(null);
    void waitForCards(withWalletSession(async wallet => {
      const certs = await listPassportCertificates(wallet);
      const known = await knownCertifierKeys().catch(() => []);
      const warnings = certs[0] ? await issuerWarnings(certs[0].subject) : undefined;
      const result = await collectCards(certs, known, c => decryptOwnFields(wallet, c),
        serial => warnings?.[digest(serial)], await loadCertifier());
      const last = result.cards.at(-1);
      if (last && last.serial === certs.at(-1)?.serialNumber) last.photo = await loadCardPhoto(last.serial).catch(() => null);
      return result;
    })).then(value => { if (live) setListing(value); }, () => { if (live) setListing('failed'); });
    return () => { live = false; setListing(null); };
    // Refresh on an explicit retry as well as on focus.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]));
  return listing;
}

export function currentOf(held: Held[] | null): Held | null {
  return held?.at(-1) ?? null;
}
