import {
  Atom, Bell, BookOpen, Box, Brain, Building2, CreditCard, Factory, FileText, History, Library, Lightbulb, LogIn,
  Settings, Store, Users, Code2, FolderKanban, type LucideIcon,
} from "lucide-react";

/** Значки статей: поле icon во frontmatter. Те же линейные значки lucide, что в меню; неизвестное имя — книга. */
export const HELP_ICONS: Record<string, LucideIcon> = {
  start: LogIn,
  lab: Atom,
  studio: Box,
  files: Library,
  knowledge: Brain,
  modelplace: Store,
  factory: Factory,
  vendor: Building2,
  notifications: Bell,
  plan: CreditCard,
  team: Users,
  projects: FolderKanban,
  settings: Settings,
  ideas: Lightbulb,
  activity: History,
  opensource: Code2,
  legal: FileText,
};

export const helpIcon = (name: string): LucideIcon => HELP_ICONS[name] ?? BookOpen;
