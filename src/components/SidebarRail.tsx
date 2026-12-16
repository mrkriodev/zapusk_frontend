import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, PanelLeft, Plus } from "lucide-react";
import logoMark from "../assets/logo-mark.png";
import UserAvatar from "./UserAvatar";
import RailTooltip from "./RailTooltip";
import { guardProfile } from "../auth/guard";
import { useAuth } from "../auth/authStore";
import { accountSections, isAccountPath, visibleNavItems } from "./navConfig";
import { brandName, t } from "../i18n/i18n";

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
  const homeLabel = t("{brand} — на главную", { brand: brandName() });
  const items = accountMode ? accountSections.flatMap((section) => section.items) : visibleNavItems(!!token);

  return (
    <div className="flex h-full w-full flex-col items-center bg-sidebar pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
      <RailTooltip label={homeLabel}>
        <Link to="/" aria-label={homeLabel} className="flex h-11 w-11 items-center justify-center">
          <img src={logoMark} alt="" className="h-9 w-9 rounded-full" />
        </Link>
      </RailTooltip>
      <div className="mt-2">
        <RailTooltip label={t("Развернуть панель")}>
          <button type="button" onClick={onExpand} aria-label={t("Развернуть панель")} className={`${btn} text-ink-2 hover:bg-panel-3`}>
            <PanelLeft className="h-5 w-5" strokeWidth={1.6} />
          </button>
        </RailTooltip>
      </div>

      <nav className="thin-scroll mt-3 flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        {accountMode ? (
          <RailTooltip label={t("На главную")}>
            <Link to="/" aria-label={t("На главную")} className={`${btn} text-ink-2 hover:bg-panel-3`}>
              <ArrowLeft className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </Link>
          </RailTooltip>
        ) : (
          <RailTooltip label={t("Новый объект")}>
            <button type="button" onClick={handleNewObject} aria-label={t("Новый объект")} className={`${btn} border border-line bg-surface text-ink-2 hover:bg-panel-3`}>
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
