import * as SecureStore from 'expo-secure-store';
import { Appearance as RNAppearance } from 'react-native';
import { parseAppearance, type Appearance } from '@/settings/content';

// Not a secret; kept in the same store as the wallet state so the app needs no second storage module.
const KEY = 'assert.appearance';

/**
 * Sets the scheme for the whole app. NativeWind and the older useTheme() tokens both read
 * React Native's Appearance, so this one call moves both.
 */
export function applyAppearance(a: Appearance): void {
  RNAppearance.setColorScheme(a === 'system' ? 'unspecified' : a);
}

export async function loadAppearance(): Promise<Appearance> {
  return parseAppearance(await SecureStore.getItemAsync(KEY).catch(() => null));
}

export async function saveAppearance(a: Appearance): Promise<void> {
  applyAppearance(a);
  await SecureStore.setItemAsync(KEY, a);
}
