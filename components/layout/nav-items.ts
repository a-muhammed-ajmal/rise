import type { ElementType } from "react";
import {
  House,
  CheckSquare,
  FolderOpen,
  Target,
  Wallet,
  Heart,
  BookOpen,
  Users,
  Settings,
  BarChart2,
} from "lucide-react";
import { RiseLogo } from "@/components/brand/rise-logo";
import type { Tone } from "@/components/ui/icon-tile";

export type NavItem = {
  href: string;
  label: string;
  icon: ElementType;
  /** Colours the icon with its module's identity. On the active page of the
   *  sidebar it turns white on the navy pill (.nav-active in app/globals.css). */
  tone: Tone;
};

const HOME: NavItem = { href: "/", label: "Home", icon: House, tone: "brand" };
const TASKS: NavItem = {
  href: "/productivity",
  label: "Tasks",
  icon: CheckSquare,
  tone: "tasks",
};
const PROJECTS: NavItem = {
  href: "/projects",
  label: "Projects",
  icon: FolderOpen,
  tone: "tasks",
};
const FINANCE: NavItem = {
  href: "/finance",
  label: "Finance",
  icon: Wallet,
  tone: "finance",
};
const WELLNESS: NavItem = {
  href: "/wellness",
  label: "Wellness",
  icon: Heart,
  tone: "wellness",
};
const GOALS: NavItem = {
  href: "/goals",
  label: "Goals",
  icon: Target,
  tone: "goals",
};
const ANALYTICS: NavItem = {
  href: "/analytics",
  label: "Analytics",
  icon: BarChart2,
  tone: "info",
};
const KNOWLEDGE: NavItem = {
  href: "/knowledge",
  label: "Knowledge",
  icon: BookOpen,
  tone: "knowledge",
};
const CRM: NavItem = { href: "/crm", label: "CRM", icon: Users, tone: "crm" };
const ASSISTANT: NavItem = {
  href: "/assistant",
  label: "AI Assistant",
  icon: RiseLogo,
  tone: "brand",
};
const SETTINGS: NavItem = {
  href: "/settings",
  label: "Settings",
  icon: Settings,
  tone: "neutral",
};

/** Desktop sidebar, top to bottom. */
export const navItems: readonly NavItem[] = [
  HOME,
  TASKS,
  PROJECTS,
  FINANCE,
  WELLNESS,
  GOALS,
  ANALYTICS,
  KNOWLEDGE,
  CRM,
  ASSISTANT,
  SETTINGS,
];

/** Phone bar: two tabs, the AI button, one tab, More. */
export const bottomNavItems = { left: [HOME, TASKS], right: FINANCE };

/** Everything the phone bar has no room for. */
export const moreItems: readonly NavItem[] = [
  PROJECTS,
  WELLNESS,
  GOALS,
  ANALYTICS,
  KNOWLEDGE,
  CRM,
  SETTINGS,
];

/** True on the item's own page and on the pages under it. */
export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}
