import { BadgeCheck, BookOpenCheck, Check, ChevronLeft, Eye, KeyRound, LifeBuoy, Minus, ShieldCheck, Zap } from 'lucide-react-native';
import { cssInterop } from 'nativewind';
import type { IconName } from './content';

// Lets lucide icons take a NativeWind className: its `color` (text-*) and size become props.
for (const icon of [BadgeCheck, BookOpenCheck, Check, ChevronLeft, Eye, KeyRound, LifeBuoy, Minus, ShieldCheck, Zap]) {
  cssInterop(icon, { className: { target: 'style', nativeStyleToProp: { color: true, width: true, height: true } } });
}

export { BadgeCheck, BookOpenCheck, Check, ChevronLeft, Minus };

export const BENEFIT_ICONS: Record<IconName, typeof ShieldCheck> = { ShieldCheck, Zap, KeyRound, Eye, BadgeCheck, LifeBuoy };
