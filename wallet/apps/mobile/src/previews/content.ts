// Preview screens for features that do not exist yet. Plain text only: nothing here is wired to anything.
// Adapted from prototype/components/requests and providers/provider-picker.tsx.

export type PreviewKey = 'providers';

export type Preview = {
  key: PreviewKey;
  title: string;
  summary: string;
  /** Example lines, shown greyed out as a sketch of the future screen. */
  sketch: { heading: string; lines: string[] }[];
};

export const PREVIEWS: readonly Preview[] = [
  {
    key: 'providers',
    title: 'National eID providers',
    summary:
      'Not available yet. You verify with your country\'s digital ID or your bank instead of a passport chip. For now, only passports work.',
    sketch: [
      { heading: 'Find your scheme', lines: ['Search by name or country', 'Older names of a scheme find the current one'] },
      { heading: 'Grouped by kind', lines: ['National eID', 'Bank', 'Accredited provider'] },
    ],
  },
];

export function previewByKey(key: string): Preview | undefined {
  return PREVIEWS.find(p => p.key === key);
}
