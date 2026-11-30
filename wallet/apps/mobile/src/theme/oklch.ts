// OKLCH -> sRGB hex. Bjorn Ottosson's OKLab matrices, then linear sRGB -> gamma, clamped (no gamut mapping).

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const gamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const hex2 = (x: number) => Math.round(clamp01(x) * 255).toString(16).padStart(2, '0');

/** Parses `oklch(L C H)` or `oklch(L C H / A%)` (L as 0-1 number) and returns `#rrggbb` or `#rrggbbaa`. */
export function oklchToHex(input: string): string {
  const m = /^oklch\(\s*([\d.]+)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?)\s*)?\)$/.exec(input.trim());
  if (!m) throw new Error(`not an oklch() value: ${input}`);
  const L = Number(m[1]);
  const C = Number(m[2]);
  const h = (Number(m[3]) * Math.PI) / 180;
  const alpha = m[4] === undefined ? 1 : m[5] ? Number(m[4]) / 100 : Number(m[4]);

  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l = Math.pow(L + 0.3963377774 * a + 0.2158037573 * b, 3);
  const mm = Math.pow(L - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(L - 0.0894841775 * a - 1.291485548 * b, 3);

  const r = 4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * mm + 1.707614701 * s;

  const rgb = '#' + hex2(gamma(r)) + hex2(gamma(g)) + hex2(gamma(bl));
  return alpha >= 1 ? rgb : rgb + hex2(alpha);
}
