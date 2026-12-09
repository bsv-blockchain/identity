import { Stack } from 'expo-router';
import { View } from 'react-native';
import { PrivacyCover } from '@/components/PrivacyCover';

// No swipe-back: the phrase screens must not be revisited by gesture. The cover keeps the phrase
// out of the app-switcher snapshot.
export default function OnboardingLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, gestureEnabled: false }} />
      <PrivacyCover />
    </View>
  );
}
