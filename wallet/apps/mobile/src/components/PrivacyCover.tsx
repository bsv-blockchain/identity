import { useSegments } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { shouldCover } from '@/flow/privacyCover';
import { useTheme } from './ui';

/** Covers the screen for the app-switcher snapshot where shouldCover says so. Render it after the Stack. */
export function PrivacyCover() {
  const t = useTheme();
  const segments = useSegments();
  const [appState, setAppState] = useState(AppState.currentState);

  useEffect(() => {
    const sub = AppState.addEventListener('change', setAppState);
    return () => sub.remove();
  }, []);

  return shouldCover(appState, segments) ? <View style={[StyleSheet.absoluteFill, { backgroundColor: t.neutral }]} /> : null;
}
