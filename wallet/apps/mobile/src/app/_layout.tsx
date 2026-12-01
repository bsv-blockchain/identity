import '@/platform/polyfills';
import '../../global.css';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { applyAppearance, loadAppearance } from '@/platform/appearance';

SplashScreen.preventAutoHideAsync();
// The saved Light/Dark choice from Settings; 'system' unless one was picked.
loadAppearance().then(applyAppearance);

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Chillax: require('../../assets/fonts/Chillax-Variable.ttf'),
  });

  useEffect(() => {
    if (loaded || error) SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;
  return <Stack screenOptions={{ headerShown: false }} />;
}
