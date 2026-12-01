import {
  BadgeCheck,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  IdCard,
  KeyRound,
  LifeBuoy,
  Minus,
  ScanLine,
  ShieldCheck,
  ShieldQuestion,
  X,
  Zap,
} from 'lucide-react-native';
import { cssInterop } from 'nativewind';

// Lets lucide icons take a NativeWind className: its `color` (text-*) and size become props.
// Register every icon the app uses here, once.
for (const icon of [BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, Eye, IdCard, KeyRound, LifeBuoy, Minus, ScanLine, ShieldCheck, ShieldQuestion, X, Zap]) {
  cssInterop(icon, { className: { target: 'style', nativeStyleToProp: { color: true, width: true, height: true } } });
}

export { BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, Eye, IdCard, KeyRound, LifeBuoy, Minus, ScanLine, ShieldCheck, ShieldQuestion, X, Zap };
