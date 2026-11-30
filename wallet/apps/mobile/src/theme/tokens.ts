// Copied verbatim from prototype/DESIGN.md (colors.light / colors.dark).
// `tertiary` (gold) is intentionally not exported: verified marks only, added with the component that needs it.
// DESIGN.md defines only a subset of dark values; the rest are unchanged from light.

export type ThemeTokens = {
  primary: string;
  secondary: string;
  neutral: string;
  surface: string;
  onSurface: string;
  onSurfaceMuted: string;
  border: string;
  error: string;
  success: string;
  warning: string;
};

export const light: ThemeTokens = {
  primary: 'oklch(0.51 0.28 264)',
  secondary: 'oklch(0.33 0.19 268)',
  neutral: 'oklch(0.963 0.0035 84)',
  surface: 'oklch(1 0 0)',
  onSurface: 'oklch(0.27 0.004 286)',
  onSurfaceMuted: 'oklch(0.5 0.008 286)',
  border: 'oklch(0.902 0.005 84)',
  error: 'oklch(0.577 0.215 27)',
  success: 'oklch(0.56 0.145 155)',
  warning: 'oklch(0.72 0.155 72)',
};

export const dark: ThemeTokens = {
  ...light,
  // dark.background in DESIGN.md is the page colour; it takes the `neutral` slot here.
  neutral: 'oklch(0.152 0.004 286)',
  surface: 'oklch(0.202 0.005 286)',
  onSurface: 'oklch(0.963 0.0025 84)',
  onSurfaceMuted: 'oklch(0.68 0.006 286)',
  primary: 'oklch(0.63 0.21 256)',
  border: 'oklch(1 0 0 / 9%)',
};

export const theme = { light, dark } as const;
