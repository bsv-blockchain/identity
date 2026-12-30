import type { CertificateResult } from '@bsv/sdk';
import { heldCard, type IdentityCardData } from './card';

export type Held = { serial: string; card: IdentityCardData; photo: string | null; issuer?: string };
export type Collection = { cards: Held[]; unreadable: string[] };

export async function collectCards(certs: CertificateResult[], known: string[],
  decrypt: (cert: CertificateResult) => Promise<Record<string, string>>,
  warning: (serial: string) => string | undefined, service?: { identityKey: string; url: string } | null,
): Promise<Collection> {
  const cards: Held[] = [];
  const unreadable: string[] = [];
  for (const cert of certs) {
    try {
      const fields = await decrypt(cert);
      if (!fields.givenNames && !fields.surname) throw new Error('Missing passport details');
      const card = heldCard(fields, cert, known);
      const note = warning(cert.serialNumber);
      cards.push({
        serial: cert.serialNumber, photo: null,
        card: note ? { ...card, warning: note, issuerUnchecked: true } : card,
        issuer: service && service.identityKey === cert.certifier ? new URL(service.url).hostname : undefined,
      });
    } catch { unreadable.push(cert.serialNumber); }
  }
  return { cards, unreadable };
}

export function homeStep(s: { resume: boolean; pending: boolean; backedUp: boolean; cards: number; unreadable: number }) {
  if (s.resume) return 'restore';
  if (s.pending) return 'pending';
  if (s.cards) return 'cards';
  if (s.unreadable) return 'repair';
  return s.backedUp ? 'passport' : 'words';
}

/** Bound the UI wait. The original wallet job stays pinned until its own completion. */
export async function waitForCards<T>(job: Promise<T>, delay = 15000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([job, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('Card check timed out')), delay);
    })]);
  } finally { clearTimeout(timer); }
}
