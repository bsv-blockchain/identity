/**
 * What the document screen shows for one certificate, after the prototype's
 * components/result/assertion-result.tsx: the level and what it rests on, the document's
 * details, and every check with a line on what it is. Pure data, no wallet access.
 *
 * The check rows are the prototype's, kept even where this app runs nothing: a check that did
 * not run shows a dash and says why, so a partial result never looks complete. Statuses come
 * from what the certificate records (paResult, chipFreshness) and its expiry date, nothing else.
 */
import { CHIP_LEVEL, SELF_SIGNED, UNCHECKED_ISSUER, cardFromFields, formatDocDate, isSelfSigned, isoDate } from '../identity/card';
import type { FaceCheckRecord } from '../face/faceCheckStore';
import type { MatchVerdict } from '../face/faceEmbed';
import { country } from './country';

export type CheckStatus = 'pass' | 'fail' | 'notChecked';

export type DocCheck = {
  label: string;
  /** Short protocol name for the chip rows (BAC, PA, ...). */
  code?: string;
  status: CheckStatus;
  /** Shown when the row is opened: what the check is, and what its result means here. */
  detail: string;
};

type Fields = Record<string, string | undefined>;

function expiryCheck(f: Fields, today: Date): DocCheck {
  const label = 'Not expired';
  const shown = f.documentExpiry ? formatDocDate(f.documentExpiry) : null;
  if (shown === null || f.documentExpiry === undefined) {
    return { label, status: 'notChecked', detail: 'The certificate has no date of expiry to check.' };
  }
  // A passport is valid through its date of expiry.
  return f.documentExpiry >= isoDate(today)
    ? { label, status: 'pass', detail: `The date of expiry, ${shown}, is still to come.` }
    : { label, status: 'fail', detail: `The passport expired on ${shown}. Scan a current passport for a new certificate.` };
}

export function documentChecks(f: Fields, today: Date): { optical: DocCheck[]; chip: DocCheck[] } {
  const self = isSelfSigned(f);
  const optical: DocCheck[] = [
    {
      label: 'Document type',
      status: 'notChecked',
      detail: "The page layout isn't checked. The camera only looks for the two code lines, and the details come from the chip.",
    },
    {
      label: 'Text fields',
      status: 'notChecked',
      detail: "The printed fields aren't compared with the code lines. The details on this screen come from the chip.",
    },
    {
      label: 'Image quality',
      status: 'notChecked',
      detail: "The photo of the page is only used to find the code lines, then deleted. Its quality isn't judged.",
    },
    {
      label: 'Authenticity',
      status: 'notChecked',
      detail: 'Checking printed security features needs infrared and ultraviolet light, which a phone camera does not have.',
    },
    {
      label: 'Visible digital seal',
      status: 'notChecked',
      detail: 'Passports do not carry a visible digital seal, so there was nothing to check.',
    },
    expiryCheck(f, today),
  ];
  const chip: DocCheck[] = [
    {
      label: 'Basic access control',
      code: 'BAC',
      status: 'pass',
      detail:
        "The key made from the code lines opened the chip, which shows the chip belongs to this photo page. The chip may have used PACE for this instead; this phone's reader doesn't say which.",
    },
    {
      label: 'Password authenticated connection establishment',
      code: 'PACE',
      status: 'notChecked',
      detail: "The newer way to open a chip. This phone's reader doesn't report whether it was used, so it isn't counted.",
    },
    {
      label: 'Chip authentication',
      code: 'CA',
      status: 'notChecked',
      detail: "Not relied on. A result the phone saw for itself can't be shown to anyone else, so a copied chip would not be noticed.",
    },
    {
      label: 'Terminal authentication',
      code: 'TA',
      status: 'notChecked',
      detail: 'Terminal authentication unlocks fingerprints, which this app never asks for and is not authorised to read.',
    },
    {
      label: 'Active authentication',
      code: 'AA',
      status: 'notChecked',
      detail: 'Not run yet. It would have the chip sign a fresh challenge, proving it is the original chip and not a copy.',
    },
    self
      ? {
          label: 'Passive authentication',
          code: 'PA',
          status: 'notChecked',
          detail: "No verification service checked the chip's signature. You signed this certificate yourself from what the chip returned.",
        }
      : {
          label: 'Passive authentication',
          code: 'PA',
          status: 'pass',
          detail:
            'The country that issued this passport signed its contents, and the verification service checked that signature against the data read from the chip.',
        },
  ];
  return { optical, chip };
}

export type LevelSummary = {
  title: string;
  /** null for a self-signed certificate: nobody else checked it, so it has no level. */
  level: 3 | null;
  meaning: string;
  evidence: string;
  goodUntil: string | null;
};

export function levelSummary(f: Fields, issuerUnchecked = false): LevelSummary {
  const card = cardFromFields(f);
  const common = {
    evidence: `Evidence: ${f.issuingState ? card.document : 'a passport'}.`,
    goodUntil: card.goodUntil === null ? null : `Good until ${card.goodUntil}, when the document expires.`,
  };
  if (issuerUnchecked) return {
    ...common, level: null, title: UNCHECKED_ISSUER.name, meaning: UNCHECKED_ISSUER.meaning,
    evidence: 'These details come from the saved certificate.',
  };
  return card.selfSigned
    ? { title: SELF_SIGNED.name, level: null, meaning: SELF_SIGNED.meaning, ...common }
    : { title: `Level ${CHIP_LEVEL.level}, ${CHIP_LEVEL.name.toLowerCase()}`, level: CHIP_LEVEL.level, meaning: CHIP_LEVEL.meaning, ...common };
}

export type DocCell = { label: string; value: string; flag?: string };

/** The Document grid: what the certificate holds. Missing values are left out; the DID and internal fields never show. */
export function documentCells(f: Fields): DocCell[] {
  const place = (label: string, code: string | undefined): DocCell[] => {
    if (!code) return [];
    const c = country(code);
    return [c.flag === null ? { label, value: c.name } : { label, value: c.name, flag: c.flag }];
  };
  const text = (label: string, v: string | undefined): DocCell[] => (v ? [{ label, value: v }] : []);
  const date = (label: string, v: string | undefined): DocCell[] => {
    const shown = v ? formatDocDate(v) : null;
    return shown === null ? [] : [{ label, value: shown }];
  };
  return [
    { label: 'Type', value: 'Passport' },
    ...place('Issuing state', f.issuingState),
    ...text('Surname', f.surname),
    ...text('Given names', f.givenNames),
    ...date('Date of birth', f.birthDate),
    ...date('Date of expiry', f.documentExpiry),
    ...place('Nationality', f.nationality),
  ];
}

/** How each face match verdict reads, wherever it is shown. */
export const FACE_OUTCOME: Record<MatchVerdict, { status: CheckStatus; title: string; text: string }> = {
  match: { status: 'pass', title: 'It matches', text: 'Your face matched your passport photo.' },
  'no-match': { status: 'fail', title: "It doesn't match", text: "Your face didn't match your passport photo." },
  inconclusive: { status: 'notChecked', title: 'Inconclusive', text: 'Inconclusive: the score fell between a match and no match.' },
};

/**
 * The prototype's "Biometric verification" rows, from the opt-in face check (src/face). Checked
 * on this phone and kept as the holder's own result: it changes no level or verdict above.
 * Both rows always show, a dash when the check wasn't run.
 */
export function faceChecks(rec: FaceCheckRecord | null): DocCheck[] {
  if (rec === null) {
    return [
      { label: 'Liveness check', status: 'notChecked', detail: 'Not run. The optional face check asks you to blink, smile or turn your head, to show a live face rather than a photo.' },
      { label: 'Face matching', status: 'notChecked', detail: "Not run. The optional face check compares your face with your passport photo, on this phone." },
    ];
  }
  const when = formatDocDate(rec.checkedAt) ?? rec.checkedAt;
  const against = rec.source === 'flow' ? "the photo from your passport's chip" : 'the passport photo kept on this phone';
  const score = `Score ${rec.score.toFixed(2)}, checked on this phone on ${when}, against ${against}.`;
  const outcome = FACE_OUTCOME[rec.match];
  const match: DocCheck = { label: 'Face matching', status: outcome.status, detail: `${outcome.text} ${score}` };
  return [
    { label: 'Liveness check', status: 'pass', detail: `A live face completed the challenges, on this phone on ${when}, and the face compared was taken during the last one. A test check: a photo shown before the challenges isn't the one compared, but it doesn't rule out a photo swapped in during them, a replayed video or a mask.` },
    match,
  ];
}
