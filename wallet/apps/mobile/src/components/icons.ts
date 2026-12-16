import {
  BadgeCheck,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  IdCard,
  ImageOff,
  KeyRound,
  LifeBuoy,
  Minus,
  Moon,
  PlayCircle,
  ScanFace,
  ScanLine,
  Settings,
  ShieldCheck,
  ShieldQuestion,
  Trash2,
  TriangleAlert,
  X,
  Zap,
} from 'lucide-react-native';
import { cssInterop } from 'nativewind';

const ICONS = { BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, Copy, Eye, IdCard, ImageOff, KeyRound, LifeBuoy, Minus, Moon, PlayCircle, ScanFace, ScanLine, Settings, ShieldCheck, ShieldQuestion, Trash2, TriangleAlert, X, Zap };

// Lets lucide icons take a NativeWind className: its `color` (text-*) and size become props.
// Register every icon the app uses here, once.
for (const icon of Object.values(ICONS)) {
  cssInterop(icon, { className: { target: 'style', nativeStyleToProp: { color: true, width: true, height: true } } });
}

export { BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, Copy, Eye, IdCard, ImageOff, KeyRound, LifeBuoy, Minus, Moon, PlayCircle, ScanFace, ScanLine, Settings, ShieldCheck, ShieldQuestion, Trash2, TriangleAlert, X, Zap };
