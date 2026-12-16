import type { LucideIcon } from "lucide-react";
import { Atom, Bell, BookMarked, BookOpen, Box, Brain, Building2, CodeXml, CreditCard, Factory, FileText, FolderKanban, History, Info, Library, Lightbulb, Settings, ShoppingBag, Store, Tags, Users } from "lucide-react";

type NavItem = { path: string; label: string; icon: LucideIcon; /** только для вошедших: гостю пункт не показываем */ authOnly?: boolean };

/** Пункты главного меню (общие для развёрнутой, свёрнутой и мобильной панели) */
export const navItems: NavItem[] = [
  { path: "/lab", label: "Лаборатория", icon: Atom },
  // P2 (ТЗ 9.6): «Проекты» — за флагом VITE_PROJECTS_ENABLED и только для зарегистрированных (Игорь, 15.12):
  // гость пункт не видит; прямой заход на /projects… — заглушка «Войти»
  ...(import.meta.env.VITE_PROJECTS_ENABLED === "1" ? [{ path: "/projects", label: "Проекты", icon: FolderKanban, authOnly: true }] : []),
  { path: "/modelplace", label: "Моделплейс", icon: Store },
  { path: "/factory", label: "Фабрика", icon: Factory },
  { path: "/knowledge", label: "Ядро знаний", icon: Brain },
];

/** Пункты меню, видимые пользователю: гостю — без authOnly. Пересчитывается при входе и выходе (useAuth) */
export const visibleNavItems = (authed: boolean) => navItems.filter((item) => authed || !item.authOnly);

/** Подпункты «Проектов» в развёрнутом меню — раскрываются, когда открыт раздел */
export const projectSubItems = [
  { to: "/projects", label: "Мои проекты", match: (pathname: string, search: string) => pathname === "/projects" && !search.includes("tab=member") },
  { to: "/projects?tab=member", label: "Где я участник", match: (pathname: string, search: string) => pathname === "/projects" && search.includes("tab=member") },
  { to: "/projects/new", label: "Создать проект", match: (pathname: string) => pathname === "/projects/new" },
];

/** Меню раздела аккаунта (по дизайну открывается из блока профиля) */
export const accountSections = [
  { title: "Создание", items: [
    { path: "/account/activity", label: "История активности", icon: History },
    { path: "/profile", label: "Мои объекты", icon: Box },
    { path: "/factory/vendor", label: "Кабинет фабриканта", icon: Building2 },
    { path: "/account/purchases", label: "Запросы на покупку", icon: ShoppingBag },
    { path: "/account/ideas", label: "Мои идеи", icon: Lightbulb },
  ] },
  { title: "Знания", items: [
    // T146: за флагом VITE_USER_FILES_ENABLED раздел — «Мои файлы» (личное ядро из файлов пользователя)
    { path: "/account/knowledge", label: import.meta.env.VITE_USER_FILES_ENABLED === "1" ? "Мои файлы" : "Личное ядро знаний", icon: Library },
  ] },
  { title: "Аккаунт", items: [
    { path: "/account/plan", label: "Тарифный план", icon: CreditCard },
    // Тарифы v2: команда «Бюро» — за флагом оплаты
    ...(import.meta.env.VITE_BILLING_ENABLED === "1" ? [{ path: "/account/team", label: "Команда", icon: Users }] : []),
    { path: "/account/notifications", label: "Уведомления", icon: Bell },
    { path: "/account/settings", label: "Настройки", icon: Settings },
  ] },
];

export const isAccountPath = (pathname: string) => pathname === "/profile" || pathname.startsWith("/account/");

/** Как у NavLink: точное совпадение или вложенный путь; «/» — только точно */
const matches = (pathname: string, path: string) =>
  path === "/" ? pathname === "/" : pathname === path || pathname.startsWith(`${path}/`);

/**
 * Название пункта, подсвеченного в развёрнутом меню для этого адреса (непереведённое), или null.
 * Берётся самый длинный совпавший путь. Кроме пунктов меню — служебные разделы (footerPages): в меню из них только
 * «Открытое ПО» (за флагом), остальные — ссылки футера главной (#225); подпись и значок нужны для шапки на телефоне.
 */
export function activeNavLabel(pathname: string): string | null {
  return activeNavItem(pathname)?.label ?? null;
}

/** Служебные разделы вне главного меню. Значок — в шапке на телефоне, когда своё название страницы не входит
 *  (например, «Политика обработки персональных данных» на /legal/privacy), иначе шапка пустая */
const footerPages: { path: string; label: string; icon: LucideIcon }[] = [
  { path: "/legal", label: "Документы", icon: FileText },
  { path: "/open-source", label: "Открытое ПО", icon: CodeXml },
  { path: "/help", label: "Инструкция", icon: BookOpen },
  { path: "/pricing", label: "Тарифы", icon: Tags },
  { path: "/about", label: "О компании", icon: Info },
  { path: "/spravochnik", label: "Справочник", icon: BookMarked },
];

/** Подсвеченный пункт меню или служебный раздел: подпись и значок — для шапки на телефоне */
export function activeNavItem(pathname: string): { label: string; icon?: LucideIcon } | null {
  const items: { path: string; label: string; icon?: LucideIcon }[] = isAccountPath(pathname) ? accountSections.flatMap((section) => section.items) : [...navItems, ...footerPages];
  const hit = items.filter((item) => matches(pathname, item.path)).sort((a, b) => b.path.length - a.path.length)[0];
  return hit ?? null;
}
