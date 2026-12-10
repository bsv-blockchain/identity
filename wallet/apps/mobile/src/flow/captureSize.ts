// After the expo-nfc-passport-reader example's MrzScanner.tsx (commit f5f3aea, MIT).

/**
 * Capture width for the MRZ scan. A TD3 MRZ is 44 characters across the page: with the page
 * filling the frame this is about 60px per character, which ML Kit reads dependably in OCR-B
 * (about 36px, at 1600px, was on the edge). The full sensor is much larger, and every frame of
 * the scan loop would then be slower to take and to read, so the loop lags and a moving hand blurs.
 */
export const TARGET_CAPTURE_WIDTH = 2600;

/** The smallest offered capture size ("WxH") whose long side reaches the target, else the largest; undefined keeps the device default. */
export function chooseCaptureSize(sizes: string[]): string | undefined {
  const parsed = sizes
    .map((size) => {
      const [width, height] = size.split('x').map(Number);
      return { size, width: width ?? 0, height: height ?? 0 };
    })
    .filter((s) => s.width > 0 && s.height > 0)
    .sort((a, b) => a.width * a.height - b.width * b.height);
  return parsed.find((s) => Math.max(s.width, s.height) >= TARGET_CAPTURE_WIDTH)?.size ?? parsed[parsed.length - 1]?.size;
}
