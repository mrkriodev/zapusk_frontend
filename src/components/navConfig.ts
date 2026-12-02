import { Atom, Box, Brain, Building2, CreditCard, Factory, History, Library, Lightbulb, Settings, ShoppingBag, ShoppingCart, Store } from "lucide-react";

/** Пункты главного меню (общие для развёрнутой и свёрнутой панели) */
export const navItems = [
  { path: "/", label: "Лаборатория", icon: Atom },
  { path: "/modelplace", label: "Моделплейс", icon: Store },
  { path: "/factory", label: "Фабрика", icon: Factory },
  { path: "/knowledge", label: "Ядро знаний", icon: Brain },
];

/** Меню раздела аккаунта (по дизайну открывается из блока профиля) */
export const accountSections = [
  { title: "Создание", items: [
    { path: "/account/activity", label: "История активности", icon: History },
    { path: "/profile", label: "Мои объекты", icon: Box },
    { path: "/account/orders", label: "Заказы", icon: ShoppingCart },
    { path: "/factory/vendor", label: "Кабинет фабриканта", icon: Building2 },
    { path: "/account/purchases", label: "Запросы на покупку", icon: ShoppingBag },
    { path: "/account/ideas", label: "Мои идеи", icon: Lightbulb },
  ] },
  { title: "Знания", items: [
    { path: "/account/knowledge", label: "Личное ядро знаний", icon: Library },
  ] },
  { title: "Аккаунт", items: [
    { path: "/account/plan", label: "Тарифный план", icon: CreditCard },
    { path: "/account/settings", label: "Настройки", icon: Settings },
  ] },
];

export const isAccountPath = (pathname: string) => pathname === "/profile" || pathname.startsWith("/account/");
