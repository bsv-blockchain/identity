// Fetches the face check's SFace model (OpenCV Zoo, Apache 2.0) into assets/models/ for every
// build with the face check (EAS hook "eas-build-post-install", or run by hand for a local dev
// build): development and preview always, production only while eas.json turns the check on
// there (EXPO_PUBLIC_FACE_CHECK=1, the same flag the app reads), so the two can't drift apart.
//
// The model sits in Git LFS, which is the trap: a raw.githubusercontent.com URL returns a
// 133-byte pointer file that looks like a successful download. So this fetches the LFS media URL
// and checks the exact size and sha256 before writing anything (after the reader example).
import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MODEL = {
  name: 'face_recognition_sface_2021dec.onnx',
  url: 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx',
  bytes: 38_696_353,
  sha256: '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79',
};

export function wantsModel(profile, faceCheckFlag) {
  return profile !== 'production' || faceCheckFlag === '1';
}

/** Throws unless `bytes` is exactly the published model. */
export function checkModel(bytes) {
  if (bytes.length !== MODEL.bytes) throw new Error(`Face model is ${bytes.length} bytes, expected ${MODEL.bytes} (an LFS pointer?)`);
  const hash = createHash('sha256').update(bytes).digest('hex');
  if (hash !== MODEL.sha256) throw new Error(`Face model sha256 ${hash} does not match ${MODEL.sha256}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const profile = process.env.EAS_BUILD_PROFILE;
  const dest = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'models', MODEL.name);
  if (!wantsModel(profile, process.env.EXPO_PUBLIC_FACE_CHECK)) {
    console.log('Face model skipped (production build without the face check).');
  } else if (existsSync(dest) && (() => { try { checkModel(readFileSync(dest)); return true; } catch { return false; } })()) {
    console.log('Face model already present and verified.');
  } else {
    const res = await fetch(MODEL.url);
    if (!res.ok) throw new Error(`Face model download failed: ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    checkModel(bytes);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
    console.log(`Face model fetched and verified (${bytes.length} bytes).`);
  }
}
