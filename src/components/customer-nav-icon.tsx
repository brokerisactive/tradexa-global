import {
  ArrowUpRight,
  Clock3,
  Headphones,
  LayoutGrid,
  Radio,
  TrendingUp,
  Users,
  Wallet,
  Landmark,
} from "lucide-react";
import type { CustomerNavIcon } from "@/lib/customer-nav";

const ICONS = {
  dashboard: LayoutGrid,
  profile: Users,
  accounts: TrendingUp,
  wallet: Landmark,
  deposit: Wallet,
  withdraw: ArrowUpRight,
  signals: Radio,
  transactions: Clock3,
  support: Headphones,
} as const;

export function CustomerNavIcon({ name, className }: { name: CustomerNavIcon; className?: string }) {
  const Icon = ICONS[name];
  return <Icon className={className} strokeWidth={1.6} aria-hidden="true" />;
}
