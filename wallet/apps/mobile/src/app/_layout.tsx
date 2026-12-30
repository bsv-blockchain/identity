import '@/platform/polyfills';
import '../../global.css';
import { useFonts } from 'expo-font';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, Pressable, Text, View } from 'react-native';
import { lockSession } from '@/platform/wallet';
import { ToastHost } from '@/components/Toast';
import { applyAppearance, loadAppearance } from '@/platform/appearance';

SplashScreen.preventAutoHideAsync();
// The saved Light/Dark choice from Settings; 'system' unless one was picked.
loadAppearance().then(applyAppearance);

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Chillax: require('../../assets/fonts/Chillax-Variable.ttf'),
  });

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state === 'background') lockSession();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;
  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      <ToastHost />
    </>
  );
}

/**
 * What a crash in any screen shows instead of a blank app: a plain apology and a way to try that
 * screen again. The error's message is not shown: it can carry details nobody needs to read.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View className="flex-1 items-center justify-center gap-3 bg-background px-8">
      <Text textBreakStrategy="balanced" accessibilityRole="header" className="text-center font-heading text-display text-foreground">
        Something went wrong
      </Text>
      <Text textBreakStrategy="balanced" className="text-center text-body text-muted-foreground">Your wallet and certificates are safe on this phone. Try again, or close and reopen Assert.</Text>
      <Pressable accessibilityRole="button" onPress={() => void retry()} className="mt-3 h-[52px] w-full items-center justify-center rounded-full bg-bolt active:opacity-90">
        <Text textBreakStrategy="balanced" className="text-body font-semibold text-bolt-foreground">Try again</Text>
      </Pressable>
    </View>
  );
}
