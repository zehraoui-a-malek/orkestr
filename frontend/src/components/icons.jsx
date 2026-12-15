/**
 * Icon set — thin wrappers over lucide-react.
 *
 * The rest of the app imports names like `TruckIcon`, not lucide's own names.
 * Keeping the wrappers means the whole UI can move to one consistent icon
 * family without touching every page, and it gives us one place to set the
 * stroke weight (1.8, slightly lighter than lucide's default 2).
 */
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  FileSpreadsheet,
  Upload,
  Building2,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Gauge,
  Info,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Moon,
  Package,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Route,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Sun,
  Trash2,
  Trophy,
  Truck,
  Users,
  Wallet,
  Wrench,
  X,
} from "lucide-react";

const icon = (Component) => {
  const Wrapped = ({ strokeWidth = 1.8, ...props }) => (
    <Component strokeWidth={strokeWidth} aria-hidden="true" {...props} />
  );
  Wrapped.displayName = Component.displayName || Component.name;
  return Wrapped;
};

export const TruckIcon = icon(Truck);
export const PackageIcon = icon(Package);
export const UsersIcon = icon(Users);
export const CalendarIcon = icon(Calendar);
export const SlidersIcon = icon(SlidersHorizontal);
export const LogoutIcon = icon(LogOut);
export const SunIcon = icon(Sun);
export const MoonIcon = icon(Moon);
export const PlusIcon = icon(Plus);
export const EditIcon = icon(Pencil);
export const TrashIcon = icon(Trash2);
export const CheckIcon = icon(Check);
export const AlertIcon = icon(AlertTriangle);
export const ClockIcon = icon(Clock);
export const SparkIcon = icon(Sparkles);
export const XIcon = icon(X);
export const MenuIcon = icon(Menu);
export const RefreshIcon = icon(RefreshCw);
export const InfoIcon = icon(Info);
export const PlayIcon = icon(Play);
export const ShieldIcon = icon(ShieldCheck);
export const RouteIcon = icon(Route);
export const BellIcon = icon(Bell);
export const MapPinIcon = icon(MapPin);
export const PauseIcon = icon(Pause);
export const GaugeIcon = icon(Gauge);
export const WrenchIcon = icon(Wrench);
export const BuildingIcon = icon(Building2);
export const ChevronDownIcon = icon(ChevronDown);
export const SendIcon = icon(Send);
export const TrophyIcon = icon(Trophy);
export const ArrowRightIcon = icon(ArrowRight);
export const ArrowLeftIcon = icon(ArrowLeft);
export const UploadIcon = icon(Upload);
export const FileSpreadsheetIcon = icon(FileSpreadsheet);
export const MessageCircleIcon = icon(MessageCircle);
export const StarIcon = icon(Star);
export const WalletIcon = icon(Wallet);
export const LockIcon = icon(Lock);
