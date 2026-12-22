import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, PanelLeft, Plus } from "lucide-react";
import logoMark from "../assets/logo-mark.png";
import UserAvatar from "./UserAvatar";
import RailTooltip from "./RailTooltip";
import { guardProfile } from "../auth/guard";
import { useAuth } from "../auth/authStore";
import { accountSections, isAccountPath, visibleNavItems } from "./navConfig";
import { t } from "../i18n/i18n";

const btn = "flex h-11 w-11 items-center justify-center rounded-xl transition-colors";
const railNav = ({ isActive }: { isActive: boolean }) =>
  `${btn} ${isActive ? "bg-sidebar-active text-ink" : "text-ink-2 hover:bg-panel-3"}`;

/** Свёрнутое главное меню: только иконки, названия — во всплывающих подсказках */
export default function SidebarRail({ onExpand, onNewChat }: { onExpand: () => void; onNewChat?: () => void }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { token } = useAuth();
  const accountMode = isAccountPath(pathname);
  const handleNewObject = onNewChat ?? (() => navigate("/lab", { state: { openCreate: true } }));
  const items = accountMode ? accountSections.flatMap((section) => section.items) : visibleNavItems(!!token);

  return (
    <div className="flex h-full w-full flex-col items-center bg-sidebar pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      {/* Вместо логотипа — кнопка разворота (замечание дизайнера 22.12, вариант A): логотип в покое, значок панели при
          наведении и фокусе с клавиатуры, на сенсорном экране без hover — значок всегда. Цель 44×44, слои друг над другом —
          при смене ничего не сдвигается. На главную из свёрнутого меню — через развёрнутое (логотип там ведёт на «/») */}
      <RailTooltip label={t("Развернуть панель")}>
        <button type="button" onClick={onExpand} aria-label={t("Развернуть панель")} data-testid="rail-expand"
          className={`group relative ${btn} text-ink-2 hover:bg-panel-3 focus-visible:bg-panel-3 focus-visible:outline-2 focus-visible:outline-accent`}>
          <img src={logoMark} alt="" data-rail-logo className="absolute inset-1 h-9 w-9 rounded-full transition-opacity group-hover:opacity-0 group-focus-visible:opacity-0 [@media(hover:none)]:opacity-0" />
          <PanelLeft aria-hidden="true" data-rail-expand-icon className="h-5 w-5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 [@media(hover:none)]:opacity-100" strokeWidth={1.6} />
        </button>
      </RailTooltip>

      <nav className="thin-scroll mt-3 flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        {accountMode ? (
          <RailTooltip label={t("На главную")}>
            <Link to="/" aria-label={t("На главную")} className={`${btn} text-ink-2 hover:bg-panel-3`}>
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </Link>
          </RailTooltip>
        ) : (
          <RailTooltip label={t("Новый объект")}>
            <button type="button" onClick={handleNewObject} aria-label={t("Новый объект")} className={`${btn} text-ink-2 hover:bg-panel-3`}>
              <Plus className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </button>
          </RailTooltip>
        )}
        {items.map(({ path, label, icon: Icon }) => (
          <RailTooltip key={path} label={t(label)}>
            <NavLink to={path} end={path === "/" || accountMode} aria-label={t(label)} className={railNav}>
              <Icon className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </NavLink>
          </RailTooltip>
        ))}
      </nav>

      {/* Профиль — только после входа, как в развёрнутом меню */}
      {token && (
        <div className="shrink-0 pt-2">
          <RailTooltip label={t("Профиль")}>
            <NavLink to="/profile" onClick={guardProfile} aria-label={t("Профиль")} data-testid="rail-profile" className={`flex h-11 w-11 items-center justify-center rounded-xl transition-colors ${accountMode ? "bg-sidebar-active" : "hover:bg-panel-3"}`}>
              <UserAvatar />
            </NavLink>
          </RailTooltip>
        </div>
      )}
    </div>
  );
}
