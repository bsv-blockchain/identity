// Preview screens for features that do not exist yet. Plain text only: nothing here is wired to anything.
// Adapted from prototype/components/requests, recovery/recovery-hub.tsx and providers/provider-picker.tsx.

export type PreviewKey = 'share' | 'recovery' | 'providers';

export type Preview = {
  key: PreviewKey;
  title: string;
  summary: string;
  /** Example lines, shown greyed out as a sketch of the future screen. */
  sketch: { heading: string; lines: string[] }[];
  /**
   * A sample request, drawn as the consent screen will look (after the EUDI wallet's data-sharing
   * guidance and the NL Wallet): who asks, why, what is required, what is optional and off by
   * default, and whether they keep it. Static: nothing on it does anything.
   */
  request?: {
    from: string;
    purpose: string;
    required: { label: string; shows: string }[];
    optional: { label: string; shows: string }[];
    keeps: string;
  };
};

export const PREVIEWS: readonly Preview[] = [
  {
    key: 'share',
    title: 'Share with a business',
    summary:
      'Later you will be able to answer a business that asks about you, and choose how much it sees: a yes or no, a range, or the value itself.',
    sketch: [
      {
        heading: 'You choose',
        lines: ['How much it sees: yes or no only', 'How long it can ask again'],
      },
      { heading: 'What you have shared', lines: ['A list of who asked, what they saw and until when'] },
    ],
    request: {
      from: 'Example Bank',
      purpose: 'To open an account',
      required: [{ label: 'Over 18', shows: 'Yes or no' }],
      optional: [{ label: 'Nationality', shows: 'The country' }],
      keeps: 'Not stored after the check',
    },
  },
  {
    key: 'recovery',
    title: 'Recovery contacts',
    summary:
      'Later you will be able to name people or devices that can help you get back in if you lose this phone. Today your recovery phrase is the only way back.',
    sketch: [
      {
        heading: 'Recovery status',
        lines: ['Any 2 of 3 can get you back in', 'Last check, last practice run, last backup'],
      },
      { heading: 'Who can help', lines: ['People you trust', 'Your other devices', 'A printed recovery kit'] },
    ],
  },
  {
    key: 'providers',
    title: 'National eID providers',
    summary:
      'Later you will be able to verify with a national eID scheme or a bank instead of reading a passport chip. Only the passport is supported today.',
    sketch: [
      { heading: 'Find your scheme', lines: ['Search by name or country', 'Older names of a scheme find the current one'] },
      { heading: 'Grouped by kind', lines: ['National eID', 'Bank', 'Accredited provider'] },
    ],
  },
];

export function previewByKey(key: string): Preview | undefined {
  return PREVIEWS.find(p => p.key === key);
}
