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
    },
  },
  plugins: [],
};
