import * as SecureStore from 'expo-secure-store';
import { deleteFaceCheck } from '../face/faceCheckStore';
import { deletePortrait, loadPortrait, savePortrait } from './portrait';

/**
 * Whether the holder wants their passport photo kept on this phone for the card: asked once,
 * before the first chip read, and changeable in Settings. It decides whether the photo is read
 * from the chip at all (includeImages) and whether it is kept once a certificate is issued.
 * Not asked yet counts as no. Reset by Delete everything, so a new wallet asks again.
 * (passport-reading spec, "Card photo on the device")
 */
export type PhotoChoice = 'keep' | 'skip';

// Not a secret; in the same store as the appearance setting.
export const PHOTO_CHOICE_KEY = 'assert.photoChoice';

export function parsePhotoChoice(v: string | null): PhotoChoice | null {
  return v === 'keep' || v === 'skip' ? v : null;
}

export async function loadPhotoChoice(): Promise<PhotoChoice | null> {
  return parsePhotoChoice(await SecureStore.getItemAsync(PHOTO_CHOICE_KEY).catch(() => null));
}

export async function savePhotoChoice(c: PhotoChoice): Promise<void> {
  await SecureStore.setItemAsync(PHOTO_CHOICE_KEY, c);
}

type KeepDeps = {
  choice(): Promise<PhotoChoice | null>;
  save(serial: string, jpeg: string | undefined): Promise<void>;
  remove(): Promise<void>;
};

/** Once a certificate is issued: keeps its photo if the holder chose to, otherwise keeps none. */
export async function keepPortrait(
  serial: string,
  jpeg: string | undefined,
  deps: KeepDeps = { choice: loadPhotoChoice, save: savePortrait, remove: deletePortrait }
): Promise<void> {
  if ((await deps.choice()) === 'keep') await deps.save(serial, jpeg);
  else await deps.remove();
}

/** Delete everything and replacing the wallet: a new wallet asks again. */
export async function forgetPhotoChoice(): Promise<void> {
  await SecureStore.deleteItemAsync(PHOTO_CHOICE_KEY);
  if (await SecureStore.getItemAsync(PHOTO_CHOICE_KEY) !== null) throw new Error('Could not clear the saved photo preference.');
}

/**
 * Settings, turning the photo off: removes the kept photo, and any face check result made against
 * it, first and records Off only once they are gone. A failed removal throws and leaves the choice
 * as it was, so the row still reads On and the holder can try again.
 */
export async function turnPhotoOff(
  deps: { remove(): Promise<void>; save(c: PhotoChoice): Promise<void> } = {
    remove: async () => {
      await Promise.all([deletePortrait(), deleteFaceCheck()]);
    },
    save: savePhotoChoice,
  }
): Promise<void> {
  await deps.remove();
  await deps.save('skip');
}

/** The card's photo for certificate `serial`: only while the holder's choice is keep. */
export async function loadCardPhoto(
  serial: string,
  deps: { choice(): Promise<PhotoChoice | null>; load(serial: string): Promise<string | null> } = { choice: loadPhotoChoice, load: loadPortrait }
): Promise<string | null> {
  return (await deps.choice()) === 'keep' ? deps.load(serial) : null;
}
