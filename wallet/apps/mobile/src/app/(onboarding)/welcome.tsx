import { router } from 'expo-router';
import { WelcomeFlow } from '@/components/welcome/WelcomeFlow';

// First run: the introduction, then the wallet is made and home opens ("try it first": the
// recovery phrase is asked for later). The last screen also offers restoring an earlier wallet.
export default function Welcome() {
  return <WelcomeFlow onFinish={() => router.push('/(onboarding)/create-wallet')} onRestore={() => router.push('/(onboarding)/restore')} />;
}
