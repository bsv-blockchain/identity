import { router } from 'expo-router';
import { WelcomeFlow } from '@/components/welcome/WelcomeFlow';

// Settings > Replay the introduction. The same slides as first run; both buttons come back here.
export default function Intro() {
  return <WelcomeFlow onFinish={() => router.back()} />;
}
