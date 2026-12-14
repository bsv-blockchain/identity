import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MODEL, checkModel, wantsModel } from './fetch-face-model.mjs';

describe('face model build hook', () => {
  it('fetches the model for development and preview builds only', () => {
    expect(wantsModel('development')).toBe(true);
    expect(wantsModel('preview')).toBe(true);
    expect(wantsModel('production')).toBe(false);
    expect(wantsModel(undefined)).toBe(true); // a local run
  });

  it('refuses a Git LFS pointer, which downloads "successfully" as 133 bytes', () => {
    const pointer = Buffer.from(`version https://git-lfs.github.com/spec/v1\noid sha256:${MODEL.sha256}\nsize ${MODEL.bytes}\n`);
    expect(() => checkModel(pointer)).toThrow(/bytes/);
  });

  it('refuses a file of the right size with the wrong contents', () => {
    expect(() => checkModel(Buffer.alloc(MODEL.bytes))).toThrow(/sha256/);
  });

  it('pins the published model', () => {
    expect(MODEL.sha256).toBe('0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79');
    expect(createHash('sha256').update('').digest('hex')).not.toBe(MODEL.sha256);
  });
});
