import {
  BadgeCheck,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Database,
  Eye,
  IdCard,
  KeyRound,
  LifeBuoy,
  Minus,
  Moon,
  PlayCircle,
  ScanLine,
  Settings,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  X,
  Zap,
} from 'lucide-react-native';
import { cssInterop } from 'nativewind';

const ICONS = { BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, Copy, Database, Eye, IdCard, KeyRound, LifeBuoy, Minus, Moon, PlayCircle, ScanLine, Settings, ShieldCheck, ShieldQuestion, Trash2, X, Zap };

// Lets lucide icons take a NativeWind className: its `color` (text-*) and size become props.
// Register every icon the app uses here, once.
for (const icon of Object.values(ICONS)) {
  cssInterop(icon, { className: { target: 'style', nativeStyleToProp: { color: true, width: true, height: true } } });
}

export { BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, Copy, Database, Eye, IdCard, KeyRound, LifeBuoy, Minus, Moon, PlayCircle, ScanLine, Settings, ShieldCheck, ShieldQuestion, Trash2, X, Zap };
