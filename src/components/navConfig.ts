import type { LucideIcon } from "lucide-react";
import { Atom, Bell, Box, Brain, Building2, CreditCard, Factory, History, Library, Lightbulb, Settings, ShoppingBag, Store, Users } from "lucide-react";

/** Пункты главного меню (общие для развёрнутой и свёрнутой панели) */
export const navItems = [
  { path: "/lab", label: "Лаборатория", icon: Atom },
  { path: "/modelplace", label: "Моделплейс", icon: Store },
  { path: "/factory", label: "Фабрика", icon: Factory },
  { path: "/knowledge", label: "Ядро знаний", icon: Brain },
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
 * Берётся самый длинный совпавший путь; «Документы», «Открытое ПО», «Инструкция», «Тарифы», «О компании» и «Справочник» — ссылки внизу меню.
 */
export function activeNavLabel(pathname: string): string | null {
  return activeNavItem(pathname)?.label ?? null;
}

/** Подсвеченный пункт меню: подпись и значок (у ссылок внизу меню значка нет) — для шапки на телефоне */
export function activeNavItem(pathname: string): { label: string; icon?: LucideIcon } | null {
  const items: { path: string; label: string; icon?: LucideIcon }[] = isAccountPath(pathname) ? accountSections.flatMap((section) => section.items) : [...navItems, { path: "/legal", label: "Документы" }, { path: "/open-source", label: "Открытое ПО" }, { path: "/help", label: "Инструкция" }, { path: "/pricing", label: "Тарифы" }, { path: "/about", label: "О компании" }, { path: "/spravochnik", label: "Справочник" }];
  const hit = items.filter((item) => matches(pathname, item.path)).sort((a, b) => b.path.length - a.path.length)[0];
  return hit ?? null;
}
