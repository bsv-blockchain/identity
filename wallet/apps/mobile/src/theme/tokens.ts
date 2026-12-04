// Values from prototype/DESIGN.md (colors.light / colors.dark), converted oklch -> hex with ./oklch.ts
// because React Native does not reliably parse oklch(). Original oklch value kept beside each token.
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
  primary: '#0644ff', // oklch(0.51 0.28 264)
  secondary: '#131a94', // oklch(0.33 0.19 268)
  neutral: '#f4f3f0', // oklch(0.963 0.0035 84)
  surface: '#ffffff', // oklch(1 0 0)
  onSurface: '#262628', // oklch(0.27 0.004 286)
  onSurfaceMuted: '#636368', // oklch(0.5 0.008 286)
  border: '#e0dedb', // oklch(0.902 0.005 84)
  error: '#dc2627', // oklch(0.577 0.215 27)
  success: '#008c4d', // oklch(0.56 0.145 155)
  warning: '#df9200', // oklch(0.72 0.155 72)
};

export const dark: ThemeTokens = {
  ...light,
  // dark.background in DESIGN.md is the page colour; it takes the `neutral` slot here.
  neutral: '#0b0b0d', // oklch(0.152 0.004 286)
  surface: '#161619', // oklch(0.202 0.005 286)
  onSurface: '#f3f3f1', // oklch(0.963 0.0025 84)
  onSurfaceMuted: '#98989c', // oklch(0.68 0.006 286)
  primary: '#0e85ff', // oklch(0.63 0.21 256)
  border: '#ffffff17', // oklch(1 0 0 / 9%)
};

export const theme = { light, dark } as const;
