import { issuerWarnings } from '@/platform/identityIntent';
import { digest } from '@/recovery/identityFile';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { decryptOwnFields, listPassportCertificates } from '@/certificate/decrypt';
import { withWalletSession } from '@/platform/wallet';
import { knownCertifierKeys } from '@/platform/certifierStore';
import { heldCard, type IdentityCardData } from './card';
import { loadCardPhoto } from './photoChoice';

/** `photo`: the passport photo kept for the card, on the newest certificate only (see portrait.ts). */
export type Held = { serial: string; card: IdentityCardData; photo: string | null };

/**
 * The holder's passport certificates, with each one's card data. Listed again whenever the
 * screen regains focus, so one issued by the flow shows without a relaunch. Decrypted fields
 * live in component state only, as does the card photo. `null` while loading or if the wallet could not be opened.
 * A new `attempt` lists them again (Home's "Try again" after a failed unlock).
 */
export function useHeldCertificates(attempt = 0): Held[] | null {
  const [held, setHeld] = useState<Held[] | null>(null);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      withWalletSession(async wallet => {
        const out: Held[] = [];
        const known = await knownCertifierKeys().catch(() => []);
        const certs = await listPassportCertificates(wallet);
        const warnings = certs[0] ? await issuerWarnings(certs[0].subject).catch(() => undefined) : undefined;
        for (const c of certs) {
          const fields = await decryptOwnFields(wallet, c).catch(() => ({}));
          const card = heldCard(fields, c, known);
          const warning = warnings?.[digest(c.serialNumber)];
          out.push({ serial: c.serialNumber, card: warning ? { ...card, warning, issuerUnchecked: true } : card, photo: null });
        }
        const last = out[out.length - 1];
        // Only while the holder keeps the photo on: a photo left behind by a failed removal never shows.
        if (last !== undefined) last.photo = await loadCardPhoto(last.serial).catch(() => null);
        if (!cancelled) setHeld(out);
      }).catch(() => {
        // The screen shows the wallet error, if any, from its own session.
      });
      return () => {
        cancelled = true;
        setHeld(null);
      };
      // `attempt` is the trigger itself: a new value lists again.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt])
  );
  return held;
}

/** The certificate the identity card shows: the last one listed. */
export function currentOf(held: Held[] | null): Held | null {
  return held !== null && held.length > 0 ? held[held.length - 1]! : null;
}
