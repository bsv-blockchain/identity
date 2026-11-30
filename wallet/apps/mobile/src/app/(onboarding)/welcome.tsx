import { router } from 'expo-router';
import { WelcomeFlow } from '@/components/welcome/WelcomeFlow';

// First run: the introduction, then wallet creation. "Get started" and "Skip for now" both lead there.
export default function Welcome() {
  return <WelcomeFlow onFinish={() => router.push('/(onboarding)/create-wallet')} />;
}
