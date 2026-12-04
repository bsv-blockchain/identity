import { BadgeCheck, BookOpenCheck, Check, ChevronLeft, Eye, KeyRound, LifeBuoy, Minus, ShieldCheck, Zap } from '../icons';
import type { IconName } from './content';

export { BadgeCheck, BookOpenCheck, Check, ChevronLeft, Minus };

export const BENEFIT_ICONS: Record<IconName, typeof ShieldCheck> = { ShieldCheck, Zap, KeyRound, Eye, BadgeCheck, LifeBuoy };
