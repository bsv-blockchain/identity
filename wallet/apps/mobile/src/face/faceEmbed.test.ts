import { describe, expect, it, vi } from 'vitest';
import { loadModel } from './faceEmbed';

// vi.mock is hoisted above the imports.
vi.mock('expo-asset', () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: null, uri: '' }) } }));
vi.mock('onnxruntime-react-native', () => ({ InferenceSession: { create: async () => Promise.reject(new Error('no runtime')) }, Tensor: class {} }));

describe('loadModel', () => {
  it('tries again after a failed load, so "Try again" can recover', async () => {
    const first = loadModel();
    await expect(first).rejects.toThrow();
    const second = loadModel();
    expect(second).not.toBe(first);
    await expect(second).rejects.toThrow();
  });
});
