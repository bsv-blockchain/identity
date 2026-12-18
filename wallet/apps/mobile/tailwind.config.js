// NativeWind 4 (Tailwind v3). Colour names match the prototype's shadcn tokens, so its class
// strings (bg-secondary, text-muted-foreground, bg-bolt, ...) port as they are. Values live in
// global.css as rgb triples, so opacity modifiers (bg-secondary/80) work.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;
const names = [
  'background', 'foreground', 'card', 'card-foreground', 'primary', 'primary-foreground',
  'secondary', 'secondary-foreground', 'muted', 'muted-foreground', 'accent', 'accent-foreground',
  'destructive', 'positive', 'positive-foreground', 'warning', 'border', 'input', 'ring',
  'bolt', 'bolt-foreground', 'gold', 'gold-deep', 'brand-cyan', 'brand-deep', 'surface', 'surface-raised',
];

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: Object.fromEntries(names.map((n) => [n, v(n)])),
      fontFamily: { heading: ['Chillax'] },
      // The type scale: seven named sizes, each with its line height, used everywhere instead of
      // ad hoc pixel sizes. Body text is 16 (the size the GOV.UK and NL Wallet apps read at); 12 is
      // the smallest, for labels and pills.
      fontSize: {
        display: ['28px', { lineHeight: '34px' }],
        title: ['22px', { lineHeight: '28px' }],
        headline: ['17px', { lineHeight: '24px' }],
        body: ['16px', { lineHeight: '24px' }],
        callout: ['14px', { lineHeight: '20px' }],
        footnote: ['13px', { lineHeight: '19px' }],
        caption: ['12px', { lineHeight: '16px' }],
      },
    },
  },
  plugins: [],
};
