import { describe, expect, it } from 'vitest';
import { TARGET_CAPTURE_WIDTH, chooseCaptureSize } from './captureSize';

describe('chooseCaptureSize', () => {
  it('picks the smallest size whose long side reaches the target, not the full sensor', () => {
    expect(chooseCaptureSize(['4032x3024', '3264x2448', '2592x1944', '1920x1080', '640x480'])).toBe('3264x2448');
    expect(chooseCaptureSize(['1080x1920', '2736x3648'])).toBe('2736x3648');
  });

  it('takes the largest offered when none reaches the target', () => {
    expect(chooseCaptureSize(['1280x720', '1920x1080'])).toBe('1920x1080');
  });

  it('ignores sizes it cannot read, and leaves the default when nothing is offered', () => {
    expect(chooseCaptureSize(['Photo', 'x', '2800x2100'])).toBe('2800x2100');
    expect(chooseCaptureSize([])).toBeUndefined();
  });

  it('targets about 60px per MRZ character', () => {
    expect(TARGET_CAPTURE_WIDTH).toBe(2600);
  });
});
