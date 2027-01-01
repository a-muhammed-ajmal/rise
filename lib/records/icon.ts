import type { ElementType } from "react";
import {
  BookOpen,
  CheckSquare,
  ClipboardCheck,
  FileText,
  Flag,
  FolderOpen,
  HandCoins,
  Heart,
  Link2,
  MessageSquare,
  NotebookPen,
  PiggyBank,
  Receipt,
  Tag,
  Target,
  Timer,
  Users,
  Wallet,
} from "lucide-react";
import type { Tone } from "@/components/ui/icon-tile";
import type { DeletableEntity } from "@/lib/ai/deletable";

/** One icon and module colour per kind of record, for lists that mix them. */
export const RECORD_ICON: Record<
  DeletableEntity,
  { icon: ElementType; tone: Tone }
> = {
  task: { icon: CheckSquare, tone: "tasks" },
  project: { icon: FolderOpen, tone: "tasks" },
  goal: { icon: Target, tone: "goals" },
  milestone: { icon: Flag, tone: "goals" },
  journal_entry: { icon: NotebookPen, tone: "goals" },
  review: { icon: ClipboardCheck, tone: "goals" },
  transaction: { icon: Receipt, tone: "finance" },
  budget: { icon: PiggyBank, tone: "finance" },
  debt: { icon: HandCoins, tone: "finance" },
  payment_method: { icon: Wallet, tone: "finance" },
  category: { icon: Tag, tone: "finance" },
  habit: { icon: Heart, tone: "wellness" },
  habit_log: { icon: Heart, tone: "wellness" },
  focus_session: { icon: Timer, tone: "wellness" },
  contact: { icon: Users, tone: "crm" },
  interaction: { icon: MessageSquare, tone: "crm" },
  note: { icon: BookOpen, tone: "knowledge" },
  document: { icon: FileText, tone: "knowledge" },
  link: { icon: Link2, tone: "knowledge" },
};
