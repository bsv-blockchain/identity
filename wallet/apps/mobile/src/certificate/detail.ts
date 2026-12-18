/**
 * What the document screen shows for one certificate, after the prototype's
 * components/result/assertion-result.tsx: the level and what it rests on, the document's
 * details, and every check with a line on what it is. Pure data, no wallet access.
 *
 * The check rows are the prototype's, kept even where this app runs nothing: a check that did
 * not run shows a dash and says why, so a partial result never looks complete. Statuses come
 * from what the certificate records (paResult, chipFreshness) and its expiry date, nothing else.
 */
import { CHIP_LEVEL, SELF_SIGNED, cardFromFields, formatDocDate, isSelfSigned, isoDate } from '../identity/card';
import type { FaceCheckRecord } from '../face/faceCheckStore';
import type { MatchVerdict } from '../face/faceEmbed';
import { country } from './country';
import type { CodeLineField } from '../flow/codeLines';
import type { ChipEvidenceRecord } from '../identity/chipEvidence';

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

/** What the chip did on the read, from the evidence kept with the certificate. */
export type ChipFindings = Pick<ChipEvidenceRecord, 'accessControl' | 'chipAuthentication' | 'passive' | 'active' | 'aa' | 'codeLines'>;

export function documentChecks(f: Fields, today: Date, found: ChipFindings | null = null): { optical: DocCheck[]; chip: DocCheck[] } {
  const self = isSelfSigned(f);
  const optical: DocCheck[] = [
    {
      label: 'Document type',
      status: 'notChecked',
      detail: "The page layout isn't checked. The camera only looks for the two code lines, and the details come from the chip.",
    },
    { label: 'Text fields', ...textFieldsRow(found) },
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
    { label: 'Basic access control', code: 'BAC', ...bacRow(found) },
    { label: 'Password authenticated connection establishment', code: 'PACE', ...paceRow(found) },
    { label: 'Chip authentication', code: 'CA', ...caRow(found) },
    {
      label: 'Terminal authentication',
      code: 'TA',
      status: 'notChecked',
      detail: 'Terminal authentication unlocks fingerprints, which this app never asks for and is not authorised to read.',
    },
    { label: 'Active authentication', code: 'AA', ...aaRow(found) },
    { label: 'Passive authentication', code: 'PA', ...paRow(self, found) },
  ];
  return { optical, chip };
}

type Row = Pick<DocCheck, 'status' | 'detail'>;

// Rows without findings are for certificates whose chip results this phone doesn't keep: ones
// made before this app version, and older ones a newer certificate's results replaced. They say
// what is known regardless, and claim nothing more.
const NOT_KEPT = "This phone keeps the chip's results for the newest certificate only, and certificates made before this app version have none.";

const FIELD_NAMES: Record<CodeLineField, string> = {
  documentCode: 'document type',
  issuingState: 'issuing country',
  surname: 'surname',
  givenNames: 'given names',
  documentNumber: 'document number',
  nationality: 'nationality',
  birthDate: 'date of birth',
  sex: 'sex',
  expiryDate: 'date of expiry',
  personalNumber: 'personal number',
};

/** "a", "a and b", "a, b and c". */
function listed(fields: CodeLineField[]): string {
  const names = fields.map((f) => FIELD_NAMES[f]);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** The code lines on the photo page, as the camera read them, against the chip's (flow/codeLines.ts). */
function textFieldsRow(found: ChipFindings | null): Row {
  if (found === null) {
    return { status: 'notChecked', detail: `Not recorded for this certificate. ${NOT_KEPT}` };
  }
  const lines = found.codeLines;
  if (lines === undefined) {
    return {
      status: 'notChecked',
      detail: 'The details were typed in rather than scanned, so only the document number and dates were compared, by opening the chip with them.',
    };
  }
  if (lines.mismatched.length > 0) {
    return {
      status: 'fail',
      detail: `The code lines on the photo page don't match the chip in the ${listed(lines.mismatched)}. The camera can misread a name, which has no check digit; scan the page again for a new certificate.`,
    };
  }
  if (lines.compared.length === 0) {
    return { status: 'notChecked', detail: "The photo page was scanned, but its code lines and the chip's couldn't be compared field by field." };
  }
  return {
    status: 'pass',
    detail: `The code lines the camera read on the photo page match the chip: ${listed(lines.compared)}.`,
  };
}

function bacRow(found: ChipFindings | null): Row {
  if (found === null) {
    return {
      status: 'pass',
      detail:
        "The key made from the code lines opened the chip, which shows the chip belongs to this photo page. The chip may have used PACE for this instead; this phone's reader doesn't say which.",
    };
  }
  switch (found.accessControl) {
    case 'BAC':
      return { status: 'pass', detail: 'The key made from the code lines opened the chip, which shows the chip belongs to this photo page.' };
    case 'PACE':
      return { status: 'notChecked', detail: 'Not needed: the chip opened with PACE, the newer way, using the same details from the photo page.' };
    case 'none':
      return { status: 'notChecked', detail: 'This chip opened without access control, so anyone close enough could read it. Older passports work this way.' };
  }
}

function paceRow(found: ChipFindings | null): Row {
  if (found === null) {
    return { status: 'notChecked', detail: `The newer way to open a chip. Not recorded for this certificate. ${NOT_KEPT}` };
  }
  return found.accessControl === 'PACE'
    ? { status: 'pass', detail: 'The details from the photo page opened the chip over PACE, which shows the chip belongs to this page and protects the read better than BAC.' }
    : { status: 'notChecked', detail: "Not used: this chip doesn't offer PACE, or didn't accept it." };
}

function caRow(found: ChipFindings | null): Row {
  switch (found?.chipAuthentication) {
    case undefined:
      return { status: 'notChecked', detail: `It has the chip prove it holds a key that can't be copied out of it. Not recorded for this certificate. ${NOT_KEPT}` };
    case 'passed':
      return {
        status: 'pass',
        detail: "The chip proved it holds the private key its signed data names, so it isn't a copy. Checked on this phone; the result can't be shown to anyone else.",
      };
    case 'failed':
      return { status: 'fail', detail: "The chip didn't prove it holds the key its signed data names. That can mean a copied chip." };
    case 'notSupported':
      return { status: 'notChecked', detail: "This chip doesn't support chip authentication." };
    case 'notRun':
      return { status: 'notChecked', detail: 'Not run on this read.' };
  }
}

function aaRow(found: ChipFindings | null): Row {
  switch (found?.active) {
    case undefined:
      return {
        status: 'notChecked',
        detail: `It has the chip sign a challenge, proving it is the original chip and not a copy. Not recorded for this certificate. ${NOT_KEPT}`,
      };
    case 'verified':
      return found.aa?.binding
        ? {
            status: 'pass',
            detail:
              "The chip signed a challenge made from your wallet's key with a key that can't be copied out of it, so it isn't a copy. The signature is kept on this phone, so it can be checked again by someone else.",
          }
        : {
            status: 'pass',
            detail: "The chip signed a random challenge with a key that can't be copied out of it, so it isn't a copy. That proves the chip to this phone only.",
          };
    case 'not-verified':
      return {
        status: 'fail',
        detail: "The chip's signature didn't check out on this phone. That can mean a copied chip.",
      };
    case 'unverifiable':
      return {
        status: 'notChecked',
        detail: "The chip signed, but its data doesn't say which hash its signature uses, so this phone couldn't check it. Nothing here guesses one.",
      };
    case 'not-signed':
      return {
        status: 'notChecked',
        detail: 'The chip has a key for this check but gave no signature on this read. Reading it again can fix that; a copied chip can never sign.',
      };
    case 'no-key':
      return { status: 'notChecked', detail: 'This chip has no key for this check. Many passports only support chip authentication.' };
  }
}

function paRow(self: boolean, found: ChipFindings | null): Row {
  if (!self) {
    // A certified certificate's PA is the verification service's, whatever this phone found.
    return {
      status: 'pass',
      detail: 'The country that issued this passport signed its contents, and the verification service checked that signature against the data read from the chip.',
    };
  }
  if (found === null) {
    return { status: 'notChecked', detail: "No verification service checked the chip's signature. You signed this certificate yourself from what the chip returned." };
  }
  const { signature, dataGroups, issuer } = found.passive;
  if (!signature || !dataGroups) {
    return { status: 'fail', detail: "The chip's data didn't match the signature over it, checked on this phone." };
  }
  return issuer
    ? {
        status: 'pass',
        detail:
          "The country that issued this passport signed its contents, and that signature was checked on this phone against the country's certificate in this app's list. No verification service checked it.",
      }
    : {
        status: 'notChecked',
        detail:
          "The data matches its signature, but the signing key couldn't be traced to the issuing country's certificate on this phone. Anyone can sign their own data, so on its own this proves little.",
      };
}

export type LevelSummary = {
  title: string;
  /** null for a self-signed certificate: nobody else checked it, so it has no level. */
  level: 3 | null;
  meaning: string;
  evidence: string;
  goodUntil: string | null;
};

export function levelSummary(f: Fields): LevelSummary {
  const card = cardFromFields(f);
  const common = {
    evidence: `Evidence: ${f.issuingState ? card.document : 'a passport'}.`,
    goodUntil: card.goodUntil === null ? null : `Good until ${card.goodUntil}, when the document expires.`,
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
