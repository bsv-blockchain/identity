import { useSegments } from 'expo-router';
import { allowScreenCaptureAsync, preventScreenCaptureAsync } from 'expo-screen-capture';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { isSensitiveScreen, shouldCover } from '@/flow/privacyCover';
import { useTheme } from './ui';

/**
 * Covers the screen for the iOS app-switcher snapshot where shouldCover says so, and sets
 * FLAG_SECURE on a sensitive screen (blank Android recents thumbnail, no screenshots or
 * recording). Render it after the Stack.
 */
export function PrivacyCover() {
  const t = useTheme();
  const segments = useSegments();
  const [appState, setAppState] = useState(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);

  const sensitive = isSensitiveScreen(segments);
  // Each layout renders its own cover, so each holds its own key.
  const key = `privacy-${segments[0]}`;
  useEffect(() => {
    if (!sensitive) return;
    void preventScreenCaptureAsync(key);
    return () => void allowScreenCaptureAsync(key);
  }, [sensitive, key]);

  return shouldCover(appState, segments) ? <View style={[StyleSheet.absoluteFill, { backgroundColor: t.neutral }]} /> : null;
}
