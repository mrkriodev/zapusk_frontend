import type { ReactNode } from "react";
import { useState } from "react";
import { PanelLeft } from "lucide-react";
import Sidebar from "./Sidebar";
import SidebarRail from "./SidebarRail";
import NotificationBell from "./notifications/NotificationBell";
import IdeaLamp from "./ideas/IdeaLamp";
import LangButton from "./LangButton";
import IdeaPanelHost from "./ideas/IdeaPanelHost";
import AccountButton from "./auth/AccountButton";
import AuthDialog from "./auth/AuthDialog";
import ListingsSync from "./modelplace/ListingsSync";
import { t } from "../i18n/i18n";
import { useLocation } from "react-router-dom";
import { activeNavLabel } from "./navConfig";

type LayoutProps = {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  onNewChat?: () => void;
  chatsSection?: ReactNode;
  /** Управляемое состояние мобильной панели (необязательно) */
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
};

const COLLAPSE_KEY = "zapusk.sidebarCollapsed";

export default function Layout({ title, actions, children, onNewChat, chatsSection, mobileOpen, onMobileOpenChange }: LayoutProps) {
  const [innerOpen, setInnerOpen] = useState(false);
  // Свёрнутое меню запоминается между разделами и после перезагрузки
  const [collapsed, setCollapsedState] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const setCollapsed = (value: boolean) => {
    setCollapsedState(value);
    localStorage.setItem(COLLAPSE_KEY, value ? "1" : "0");
  };
  const isMobileOpen = mobileOpen ?? innerOpen;
  // T137: название раздела в шапке повторяет подсвеченный пункт развёрнутого меню — на десктопе его не показываем.
  // При свёрнутом меню (только значки) и на телефоне (меню скрыто) оно остаётся: это единственная подпись раздела.
  const { pathname } = useLocation();
  const activeLabel = activeNavLabel(pathname);
  const duplicateTitle = !collapsed && typeof title === "string" && activeLabel !== null && title === t(activeLabel);
  const setMobileOpen = (open: boolean) => (onMobileOpenChange ?? setInnerOpen)(open);

  // relative: каркас — блок-контейнер для всех absolute внутри. Без него sr-only и прочие absolute без
  // позиционированного предка выпадают из overflow-hidden и растягивают документ: страница уезжает
  // целиком, снизу открывается белая полоса (T142, /knowledge при 1024×768).
  return (
    <div className="relative flex h-dvh w-full overflow-hidden bg-surface text-ink">
      {collapsed ? (
        <aside className="hidden w-16 shrink-0 border-r border-line/60 lg:block">
          <SidebarRail onNewChat={onNewChat} onExpand={() => setCollapsed(false)} />
        </aside>
      ) : (
        <aside className="hidden w-60 shrink-0 border-r border-line/60 lg:block">
          <Sidebar onNewChat={onNewChat} chatsSection={chatsSection} onCollapse={() => setCollapsed(true)} />
        </aside>
      )}

      {isMobileOpen && <div onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/40 lg:hidden" />}
      {/* Закрытое меню: inert убирает его из табуляции и чтения экранными дикторами, тень — только у открытого (S13) */}
      <aside className={`fixed inset-y-0 left-0 z-50 w-[78%] max-w-72 transition-transform duration-300 lg:hidden ${isMobileOpen ? "translate-x-0 shadow-2xl" : "-translate-x-full"}`} aria-hidden={!isMobileOpen} inert={!isMobileOpen}>
        <Sidebar
          onNewChat={onNewChat ? () => { onNewChat(); } : undefined}
          chatsSection={chatsSection}
          onClose={() => setMobileOpen(false)}
          onNavigate={() => setMobileOpen(false)}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center gap-3 px-4 lg:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} aria-label={t("Открыть панель")} className="rounded-lg p-1.5 text-ink-2 hover:bg-panel-2 lg:hidden">
            <PanelLeft className="h-5 w-5" strokeWidth={1.6} />
          </button>
          <div className={`min-w-0 flex-1 truncate text-lg font-medium tracking-tight lg:text-[22px] ${duplicateTitle ? "lg:invisible" : ""}`}
            data-header-title data-duplicate={duplicateTitle ? "yes" : undefined}>{title}</div>
          {actions}
          <NotificationBell />
          <IdeaLamp />
          <LangButton />
          <AccountButton />
        </header>
        <div className="flex min-h-0 flex-1 flex-col">{children}</div>
      </div>
      <IdeaPanelHost />
      <AuthDialog />
      <ListingsSync />
    </div>
  );
}
