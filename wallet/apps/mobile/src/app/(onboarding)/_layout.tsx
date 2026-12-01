import { Stack } from 'expo-router';

// No swipe-back: the phrase screens must not be revisited by gesture.
export default function OnboardingLayout() {
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: false }} />;
}
