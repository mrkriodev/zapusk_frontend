import type { ReactNode } from "react";
import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronUp, PanelLeft, Plus, X } from "lucide-react";
import logoMark from "../assets/logo-mark.png";
import UserAvatar from "./UserAvatar";
import { accountSections, isAccountPath, navItems } from "./navConfig";
import { brandName, t } from "../i18n/i18n";
import { displayName, useAuth } from "../auth/authStore";
import { SHOW_OPEN_SOURCE } from "../config/features";
import { guardProfile } from "../auth/guard";
import { openCookieSettings } from "../analytics/consent";
import { metrikaAvailable } from "../analytics/metrika";

type SidebarProps = {
  onNewChat?: () => void;
  chatsSection?: ReactNode;
  onCollapse?: () => void;
  onClose?: () => void;
  onNavigate?: () => void;
};

const navClass = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[14px] transition-colors ${
    isActive ? "bg-sidebar-active font-medium text-ink" : "text-ink-2 hover:bg-panel-3"
  }`;

export function SectionTitle({ children, open, onToggle }: { children: ReactNode; open?: boolean; onToggle?: () => void }) {
  if (!onToggle) return <p className="px-2.5 pb-1.5 pt-1 text-[13px] text-muted">{children}</p>;
  return (
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center justify-between px-2.5 pb-1.5 pt-1 text-[13px] text-muted hover:text-ink-2">
      {children}
      <ChevronUp className={`h-4 w-4 transition-transform ${open ? "" : "rotate-180"}`} />
    </button>
  );
}

export default function Sidebar({ onNewChat, chatsSection, onCollapse, onClose, onNavigate }: SidebarProps) {
  const [chatsOpen, setChatsOpen] = useState(true);
  const { user, token } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // Вне Лаборатории «Новый объект» переводит в Лабораторию и сразу открывает окно создания
  const handleNewObject = onNewChat ?? (() => {
    onNavigate?.();
    navigate("/lab", { state: { openCreate: true } });
  });
  const accountMode = isAccountPath(pathname);
  const onLanding = pathname === "/";
  // 08.12 (Игорь): в разделах Лаборатория, Моделплейс, Фабрика и Ядро знаний (и их подстраницах) ссылок внизу нет —
  // все они в футере главной; в кабинете, документах, инструкции и т. п. остаются, чтобы не терять навигацию
  const inSection = /^\/(lab|modelplace|factory|knowledge)(\/|$)/.test(pathname);

  return (
    <div className="flex h-full w-full flex-col bg-sidebar">
      <div className="flex items-center justify-between px-3 pb-4 pt-3">
        <Link to="/" onClick={onNavigate} aria-label={t("{brand} — на главную", { brand: brandName() })} className="flex items-center gap-2.5">
          <img src={logoMark} alt="" className="h-9 w-9 rounded-full" />
          <span className="text-[15px] font-semibold tracking-tight text-ink">{brandName()}</span>
        </Link>
        <div className="flex items-center gap-1 text-ink-2">
          {onCollapse && (
            <button type="button" onClick={onCollapse} aria-label={t("Свернуть панель")} className="rounded-lg p-1.5 hover:bg-panel-3">
              <PanelLeft className="h-5 w-5" strokeWidth={1.6} />
            </button>
          )}
          {onClose && (
            <button type="button" onClick={onClose} aria-label={t("Закрыть панель")} className="rounded-lg p-1.5 hover:bg-panel-3">
              <X className="h-5 w-5" strokeWidth={1.6} />
            </button>
          )}
        </div>
      </div>

      {accountMode ? (
        <nav className="thin-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-2">
          <Link to="/" onClick={onNavigate} className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[14px] text-ink-2 transition-colors hover:bg-panel-3">
            <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.6} />
            {t("На главную")}
          </Link>
          {accountSections.map((section) => (
            <div key={section.title} className="space-y-0.5">
              {section.items.map(({ path, label, icon: Icon }) => (
                <NavLink key={path} to={path} end={path === "/"} onClick={onNavigate} className={navClass}>
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
                  {t(label)}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
      ) : (
      // На низких экранах прокручивается вся середина панели, а «Недавние проекты» не сжимаются до нуля
      <div className="thin-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
      <nav className="shrink-0 space-y-0.5 px-2">
        <button type="button" onClick={handleNewObject} className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[14px] text-ink-2 transition-colors hover:bg-panel-3">
          <Plus className="h-[18px] w-[18px]" strokeWidth={1.6} />
          {t("Новый объект")}
        </button>
        {navItems.map(({ path, label, icon: Icon }) => (
          <NavLink key={path} to={path} end={path === "/"} onClick={onNavigate} className={navClass}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
            {t(label)}
          </NavLink>
        ))}
      </nav>

      <div className={`mt-5 flex flex-1 flex-col px-2 ${token && chatsSection && chatsOpen ? "min-h-40" : "min-h-0"}`}>
        {/* «Недавние проекты» — только после входа (T183) */}
        {token && chatsSection && (
          <>
            <div data-testid="sidebar-recent"><SectionTitle open={chatsOpen} onToggle={() => setChatsOpen((value) => !value)}>{t("Недавние проекты")}</SectionTitle></div>
            {chatsOpen && <div className="thin-scroll fade-bottom min-h-0 flex-1 overflow-y-auto pb-6">{chatsSection}</div>}
          </>
        )}
      </div>
      </div>
      )}

      <div className="px-2 pb-3 pt-2">
        {/* Блок профиля — только после входа; гость входит из шапки или окна входа */}
        {token && (
          <NavLink to="/profile" onClick={(e) => { onNavigate?.(); guardProfile(e); }} data-testid="sidebar-profile" className={`flex items-center gap-3 rounded-xl px-2 py-2 transition-colors ${accountMode ? "bg-sidebar-active" : "hover:bg-panel-3"}`}>
            <UserAvatar />
            <span className="min-w-0">
              <span className="block truncate text-[14px] font-medium text-ink">{displayName(user) ?? t("Профиль")}</span>
              <span className="block truncate text-xs text-muted">{user?.email ?? t("Объекты и аккаунт")}</span>
            </span>
          </NavLink>
        )}
        {/* На главной «/» эти ссылки — в футере страницы (SiteFooter), здесь их нет, чтобы не было дублей; в разделах — тоже нет */}
        {!onLanding && !inSection && (
        <div className="mt-1 flex flex-wrap gap-x-3 px-2">
          <NavLink to="/help" onClick={onNavigate} data-testid="footer-help"
            className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
            {t("Инструкция")}
          </NavLink>
          <NavLink to="/pricing" onClick={onNavigate} data-testid="footer-pricing"
            className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
            {t("Тарифы")}
          </NavLink>
          <NavLink to="/about" onClick={onNavigate} data-testid="footer-about"
            className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
            {t("О компании")}
          </NavLink>
          <NavLink to="/legal" onClick={onNavigate}
            className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
            {t("Документы")}
          </NavLink>
          {SHOW_OPEN_SOURCE && (
            <NavLink to="/open-source" onClick={onNavigate} data-testid="footer-open-source"
              className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
              {t("Открытое ПО")}
            </NavLink>
          )}
          <NavLink to="/spravochnik" onClick={onNavigate} data-testid="footer-spravochnik"
            className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
            {t("Справочник")}
          </NavLink>
          {/* Снова открывает баннер cookie — только если в сборке есть счётчик Метрики */}
          {metrikaAvailable() && (
            <button type="button" data-testid="footer-cookie-settings" onClick={() => { openCookieSettings(); onNavigate?.(); }}
              className="block text-[12px] text-muted transition-colors hover:text-ink-2">
              {t("Настройки cookie")}
            </button>
          )}
        </div>
        )}
      </div>
    </div>
  );
}
