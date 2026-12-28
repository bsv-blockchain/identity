import { Stack } from 'expo-router';
import { StatusBar, useColorScheme, View } from 'react-native';
import { PrivacyCover } from '@/components/PrivacyCover';

// No swipe-back: the phrase screens must not be revisited by gesture. The cover keeps the phrase
// out of the app-switcher snapshot.
export default function OnboardingLayout() {
  const dark = useColorScheme() === 'dark';
  return (
    <View style={{ flex: 1 }}>
      <StatusBar barStyle={dark ? 'light-content' : 'dark-content'} />
      <Stack screenOptions={{ headerShown: false, gestureEnabled: false }} />
      <PrivacyCover />
    </View>
  );
}
