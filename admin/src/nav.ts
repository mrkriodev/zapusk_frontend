import type { LucideIcon } from "lucide-react";
import { BookText, FileCheck2, Bot, Boxes, Coins, CreditCard, Factory, Gauge, Inbox, LayoutGrid, Library, Lightbulb, ListChecks, Megaphone, MessageSquareText, ScrollText, Server, ShieldCheck, ShoppingBag, SpellCheck, Store, Users } from "lucide-react";
import { t } from "./i18n";
import { canAccess, type Section } from "./roles";

export type Leaf = { to: string; label: string; icon: LucideIcon; section: Section; end?: boolean };
export type Group = { id: string; label: string; icon: LucideIcon; children: Leaf[] };
export type Entry = Leaf | Group;

export const isGroup = (e: Entry): e is Group => "children" in e;

/**
 * Меню. Подпункты групп сохраняют прежние маршруты (/terms, /reasons, /idea-templates) —
 * закладки работают. Каждый подпункт виден по своему праву; группа без доступных подпунктов скрыта.
 */
const DRAFTS_LEAF = "/knowledge/drafts";

export const ENTRIES: Entry[] = [
  { to: "/", label: t("nav.dashboard"), icon: Gauge, section: "dashboard", end: true },
  { to: "/users", label: t("nav.users"), icon: Users, section: "users" },
  { to: "/objects", label: t("nav.objects"), icon: Boxes, section: "objects" },
  { to: "/jobs", label: t("nav.jobs"), icon: ListChecks, section: "jobs" },
  { to: "/moderation", label: t("nav.moderation"), icon: Store, section: "moderation" },
  {
    id: "modelplace",
    label: t("nav.modelplace"),
    icon: ShoppingBag,
    children: [
      { to: "/modelplace", label: t("nav.modelplace.catalog"), icon: LayoutGrid, section: "modelplace" },
      { to: "/terms", label: t("nav.terms"), icon: SpellCheck, section: "terms" },
      { to: "/reasons", label: t("nav.reasons"), icon: BookText, section: "reasons" },
    ],
  },
  { to: "/factory", label: t("nav.factory"), icon: Factory, section: "factory" },
  { to: "/billing", label: t("nav.billing"), icon: CreditCard, section: "billing" },
  { to: "/credits", label: t("nav.credits"), icon: Coins, section: "credits" },
  {
    id: "ideas",
    label: t("nav.ideas"),
    icon: Lightbulb,
    children: [
      { to: "/ideas", label: t("nav.ideas.list"), icon: Inbox, section: "ideas" },
      { to: "/idea-templates", label: t("nav.idea_templates"), icon: MessageSquareText, section: "idea_templates" },
    ],
  },
  { to: "/knowledge", label: t("nav.knowledge"), icon: Library, section: "knowledge" },
  // Черновики Справочника — отдельным пунктом только тем, кому «Ядро знаний» целиком закрыто (владелец агентов)
  { to: DRAFTS_LEAF, label: t("nav.spravochnik_drafts"), icon: FileCheck2, section: "spravochnik_drafts" },
  { to: "/infra", label: t("nav.infra"), icon: Server, section: "infra" },
  { to: "/agents", label: t("nav.agents"), icon: Bot, section: "agents" },
  { to: "/updates", label: t("nav.updates"), icon: Megaphone, section: "updates" },
  { to: "/members", label: t("nav.members"), icon: ShieldCheck, section: "members" },
  { to: "/audit", label: t("nav.audit"), icon: ScrollText, section: "audit" },
];

/** Меню с учётом прав: подпункты — по своему праву, пустые группы убраны.
 *  drafts — раздел «Черновики Справочника» есть на сервере (useDraftsEnabled). */
export function visibleEntries(roles: readonly string[] | undefined, drafts = false): Entry[] {
  return ENTRIES.flatMap((e): Entry[] => {
    if (!isGroup(e) && e.to === DRAFTS_LEAF) return drafts && !canAccess(roles, "knowledge") && canAccess(roles, e.section) ? [e] : [];
    if (!isGroup(e)) return canAccess(roles, e.section) ? [e] : [];
    const children = e.children.filter((c) => canAccess(roles, c.section));
    return children.length ? [{ ...e, children }] : [];
  });
}

export const matches = (path: string, leaf: Leaf) => (leaf.end ? path === leaf.to : path === leaf.to || path.startsWith(leaf.to + "/"));
export const groupActive = (path: string, g: Group) => g.children.some((c) => matches(path, c));

