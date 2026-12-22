import type { ReactNode } from "react";
import { Fragment, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ChevronUp, PanelLeft, Plus, X } from "lucide-react";
import logoMark from "../assets/logo-mark.png";
import UserAvatar from "./UserAvatar";
import { accountSections, isAccountPath, projectSubItems, visibleNavItems } from "./navConfig";
import { brandName, t } from "../i18n/i18n";
import { displayName, useAuth } from "../auth/authStore";
import { SHOW_OPEN_SOURCE } from "../config/features";
import { guardProfile } from "../auth/guard";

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
  const { pathname, search } = useLocation();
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
      <div className="flex shrink-0 items-center justify-between px-3 pb-4 pt-3">
        <Link to="/" onClick={onNavigate} aria-label={t("{brand} — на главную", { brand: brandName() })} className="flex items-center gap-2.5">
          <img src={logoMark} alt="" className="h-9 w-9 rounded-full" />
          <span className="text-[15px] font-semibold tracking-tight text-ink">{brandName()}</span>
        </Link>
        <div className="flex items-center gap-1 text-ink-2">
          {onCollapse && (
            <button type="button" onClick={onCollapse} aria-label={t("Свернуть панель")} data-sidebar-collapse className="rounded-lg p-1.5 hover:bg-panel-3">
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
      // На низких экранах прокручивается вся середина панели, а «Недавние объекты» не сжимаются до нуля
      <div className="thin-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
      <nav className="shrink-0 space-y-0.5 px-2">
        <button type="button" onClick={handleNewObject} className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-[14px] text-ink-2 transition-colors hover:bg-panel-3">
          <Plus className="h-[18px] w-[18px]" strokeWidth={1.6} />
          {t("Новый объект")}
        </button>
        {visibleNavItems(!!token).map(({ path, label, icon: Icon }) => (
          <Fragment key={path}>
            <NavLink to={path} end={path === "/"} onClick={onNavigate} className={navClass}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
              {t(label)}
            </NavLink>
            {/* P2: подпункты «Проектов» — только внутри раздела */}
            {path === "/projects" && pathname.startsWith("/projects") && (
              <div data-testid="projects-subnav" className="ml-[22px] space-y-0.5 border-l border-line pl-2">
                {projectSubItems.map((item) => {
                  const active = item.match(pathname, search);
                  return (
                    <Link key={item.to} to={item.to} onClick={onNavigate} aria-current={active ? "page" : undefined}
                      className={`block rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${active ? "bg-sidebar-active font-medium text-ink" : "text-ink-2 hover:bg-panel-3"}`}>
                      {t(item.label)}
                    </Link>
                  );
                })}
              </div>
            )}
          </Fragment>
        ))}
      </nav>

      <div className={`mt-5 flex flex-1 flex-col px-2 ${token && chatsSection && chatsOpen ? "min-h-40" : "min-h-0"}`}>
        {/* «Недавние объекты» — только после входа (T183) */}
        {token && chatsSection && (
          <>
            <div data-testid="sidebar-recent"><SectionTitle open={chatsOpen} onToggle={() => setChatsOpen((value) => !value)}>{t("Недавние объекты")}</SectionTitle></div>
            {chatsOpen && <div className="thin-scroll fade-bottom min-h-0 flex-1 overflow-y-auto pb-6">{chatsSection}</div>}
          </>
        )}
      </div>
      </div>
      )}

      <div data-testid="sidebar-bottom" className="shrink-0 px-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2">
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
        {/* 09.12 (Игорь): «Инструкция», «Тарифы», «О компании», «Документы», «Справочник» и «Настройки cookie» — только в футере
            главной (SiteFooter). Страницы открываются по прямой ссылке. Здесь остаётся только «Открытое ПО» (за флагом) */}
        {SHOW_OPEN_SOURCE && !onLanding && !inSection && (
        <div className="mt-1 flex flex-wrap gap-x-3 px-2">
          <NavLink to="/open-source" onClick={onNavigate} data-testid="footer-open-source"
            className={({ isActive }) => `block text-[12px] transition-colors ${isActive ? "font-medium text-ink" : "text-muted hover:text-ink-2"}`}>
            {t("Открытое ПО")}
          </NavLink>
        </div>
        )}
      </div>
    </div>
  );
}
