import {
  CreditCard,
  HandHeart,
  Smartphone,
  UserRoundPlus,
  UsersRound,
  ShieldAlert,
  CheckCheck,
  BadgeCheck,
  BookOpenCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Copy,
  Eye,
  EyeOff,
  Fingerprint,
  Flashlight,
  FlashlightOff,
  IdCard,
  ImageOff,
  Info,
  KeyRound,
  Keyboard,
  LifeBuoy,
  ListChecks,
  Minus,
  Moon,
  PenLine,
  PlayCircle,
  RotateCcw,
  ScanFace,
  ScanLine,
  Settings,
  ShieldCheck,
  ShieldQuestion,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  TriangleAlert,
  X,
  Zap,
} from 'lucide-react-native';
import { cssInterop } from 'nativewind';

const ICONS = { CreditCard, HandHeart, Smartphone, UserRoundPlus, UsersRound, ShieldAlert, CheckCheck, BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, CircleCheck, Copy, Eye, EyeOff, Fingerprint, Flashlight, FlashlightOff, IdCard, ImageOff, Info, KeyRound, Keyboard, LifeBuoy, ListChecks, Minus, Moon, PenLine, PlayCircle, RotateCcw, ScanFace, ScanLine, Settings, ShieldCheck, ShieldQuestion, Sparkles, Sun, Timer, Trash2, TriangleAlert, X, Zap };

// Lets lucide icons take a NativeWind className: its `color` (text-*) and size become props.
// Register every icon the app uses here, once.
for (const icon of Object.values(ICONS)) {
  cssInterop(icon, { className: { target: 'style', nativeStyleToProp: { color: true, width: true, height: true } } });
}

export { CreditCard, HandHeart, Smartphone, UserRoundPlus, UsersRound, ShieldAlert, CheckCheck, BadgeCheck, BookOpenCheck, Check, ChevronLeft, ChevronRight, CircleCheck, Copy, Eye, EyeOff, Fingerprint, Flashlight, FlashlightOff, IdCard, ImageOff, Info, KeyRound, Keyboard, LifeBuoy, ListChecks, Minus, Moon, PenLine, PlayCircle, RotateCcw, ScanFace, ScanLine, Settings, ShieldCheck, ShieldQuestion, Sparkles, Sun, Timer, Trash2, TriangleAlert, X, Zap };
