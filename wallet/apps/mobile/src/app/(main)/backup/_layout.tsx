import { Stack } from 'expo-router';
import { useEffect } from 'react';
import { dropWords } from '@/backup/session';

// The backup flow: why, the words, the check, done. Presented as a modal over whatever asked for
// it ((main)/_layout.tsx). No swipe-back: the words must not be revisited by gesture, and the
// phrase held for the check is dropped when the flow closes. The (main) layout's PrivacyCover
// treats every screen here as sensitive (flow/privacyCover.ts: 'backup').
export default function BackupLayout() {
  useEffect(() => dropWords, []);
  return <Stack screenOptions={{ headerShown: false, gestureEnabled: false }} />;
}
