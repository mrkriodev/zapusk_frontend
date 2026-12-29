import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Activity, Banknote, ChevronDown, ClipboardList, LogOut, Menu, PanelLeftClose, PanelLeftOpen, X, type LucideIcon,
} from "lucide-react";
import logoMark from "../../../src/assets/logo-mark.png";
import { api } from "../api";
import { canAccess, roleLabel } from "../roles";
import { session, useSession } from "../session";
import { useModerationCounts } from "../moderation";
import { useIdeaCounts } from "../ideas";
import { useFactoryCounts } from "../factory";
import { DOT, overallOf, useInfraStatus } from "../infra";
import { t } from "../i18n";
import { ENTRIES, groupActive, isGroup, visibleEntries, type Group, type Leaf } from "../nav";
import { useDraftsEnabled } from "../spravochnikDrafts";

const SOON: { label: string; icon: LucideIcon }[] = [
  { label: "Экспортный контроль", icon: ClipboardList },
  { label: "Финансы", icon: Banknote },
];

async function logout() {
  try {
    await api("/admin/auth/logout", { method: "POST" });
  } catch {
    /* сессия уже недействительна — всё равно выходим */
  }
  session.clear();
}

/* ---------- свёрнутое меню: состояние ---------- */

const COLLAPSED_KEY = "zapusk.admin.nav.collapsed";

function useCollapsed() {
  const [collapsed, set] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) === "1";
    } catch {
      return false;
    }
  });
  const toggle = useCallback(() => {
    set((v) => {
      try {
        localStorage.setItem(COLLAPSED_KEY, v ? "0" : "1");
      } catch {
        /* без сохранения */
      }
      return !v;
    });
  }, []);
  return [collapsed, toggle] as const;
}

/* ---------- бейджи ---------- */

type BadgeInfo = { count?: number; danger?: boolean; title: string; label: string; dotClass?: string; testId?: string; status?: string };

function useBadges(): Record<string, BadgeInfo | undefined> {
  const { me } = useSession();
  const counts = useModerationCounts(canAccess(me?.roles, "moderation"));
  const ideas = useIdeaCounts(canAccess(me?.roles, "ideas"));
  const factory = useFactoryCounts(canAccess(me?.roles, "factory"));
  const infra = useInfraStatus(canAccess(me?.roles, "infra"));
  const ideasOpen = ideas ? ideas.submitted + ideas.in_review : 0;
  return {
    "/moderation":
      counts && counts.pending > 0
        ? {
            count: counts.pending,
            danger: !!(counts.overdue || counts.stop),
            title: `На проверке: ${counts.pending}${counts.overdue ? `, просрочено: ${counts.overdue}` : ""}${counts.stop ? `, стоп по автопроверке: ${counts.stop}` : ""}`,
            label: `На проверке: ${counts.pending}`,
          }
        : undefined,
    "/factory":
      factory && factory.pending > 0
        ? {
            count: factory.pending,
            danger: !!factory.overdue,
            title: `Заявок фабрикантов на проверке: ${factory.pending}${factory.overdue ? `, просрочено: ${factory.overdue}` : ""}`,
            label: `Заявок фабрикантов на проверке: ${factory.pending}`,
          }
        : undefined,
    "/infra": infra
      ? { title: `Платформа: ${overallOf(infra).label}`, label: `Платформа: ${overallOf(infra).label}`, dotClass: DOT[overallOf(infra).tone], testId: "infra-dot", status: infra }
      : undefined,
    "/ideas":
      ideas && ideasOpen > 0
        ? {
            count: ideasOpen,
            danger: !!ideas.overdue,
            title: `Открытых идей: ${ideasOpen}${ideas.overdue ? `, без ответа больше 14 дней: ${ideas.overdue}` : ""}`,
            label: `Открытых идей: ${ideasOpen}`,
          }
        : undefined,
  };
}

function BadgeView({ b, compact = false }: { b: BadgeInfo; compact?: boolean }) {
  if (b.dotClass)
    return (
      <span
        data-testid={b.testId}
        data-status={b.status}
        title={b.title}
        role="img"
        aria-label={b.label}
        className={`${compact ? "absolute right-1.5 top-1.5 ring-2 ring-sidebar" : "ml-auto"} h-2.5 w-2.5 shrink-0 rounded-full ${b.dotClass}`}
      />
    );
  return (
    <span
      title={b.title}
      aria-label={b.label}
      className={`${compact ? "absolute -right-0.5 -top-0.5 min-w-[18px] px-1 text-center text-[10px] leading-[16px] ring-2 ring-sidebar" : "ml-auto px-1.5 py-px text-[11px]"} shrink-0 rounded-full font-semibold tabular-nums text-white ${b.danger ? "bg-danger-strong" : "bg-accent-strong"}`}
    >
      {b.count}
    </span>
  );
}

const rowCls = (active: boolean) =>
  `flex items-center gap-3 rounded-xl px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent ${
    active ? "bg-sidebar-active font-medium text-ink" : "text-ink-2 hover:bg-panel-3 hover:text-ink"
  }`;

/* ---------- развёрнутое меню ---------- */

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { me } = useSession();
  const { pathname } = useLocation();
  const entries = visibleEntries(me?.roles, useDraftsEnabled(me?.roles) === true);
  const badges = useBadges();
  const activeGroup = (path: string) => ENTRIES.filter(isGroup).find((g) => groupActive(path, g))?.id;
  const [open, setOpen] = useState<Set<string>>(() => new Set(activeGroup(pathname) ? [activeGroup(pathname)!] : []));
  // Открыли подпункт (ссылкой, закладкой, «назад») — его группа раскрывается
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    const id = activeGroup(pathname);
    if (id && !open.has(id)) setOpen(new Set(open).add(id));
  }
  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const leaf = ({ to, label, icon: Icon, end }: Leaf, sub = false) => (
    <li key={to}>
      <NavLink to={to} end={end} onClick={onNavigate} className={({ isActive }) => `${rowCls(isActive)} ${sub ? "min-h-9 py-1.5 leading-snug" : "h-10"}`}>
        <Icon className={`${sub ? "h-4 w-4" : "h-[18px] w-[18px]"} shrink-0`} strokeWidth={1.8} />
        {/* Подпункт с длинной подписью переносится, а не обрезается */}
        <span className={`min-w-0 flex-1 ${sub ? "break-words" : "truncate"}`}>{label}</span>
        {badges[to] && <BadgeView b={badges[to]!} />}
      </NavLink>
    </li>
  );

  return (
    <nav aria-label={t("nav.sections")} className="thin-scroll flex-1 overflow-y-auto px-3 pb-3">
      <ul className="space-y-0.5">
        {entries.map((e) => {
          if (!isGroup(e)) return leaf(e);
          const expanded = open.has(e.id);
          const within = groupActive(pathname, e);
          const listId = `nav-group-${e.id}`;
          const childBadge = e.children.map((c) => badges[c.to]).find(Boolean);
          const Icon = e.icon;
          return (
            <li key={e.id} data-group={e.id}>
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={listId}
                onClick={() => toggle(e.id)}
                className={`${rowCls(false)} h-10 w-full text-left ${within ? "font-medium text-ink" : ""}`}
              >
                <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
                <span className="min-w-0 flex-1 truncate">{e.label}</span>
                {!expanded && childBadge && <BadgeView b={childBadge} />}
                <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-muted transition-transform ${expanded ? "rotate-180" : ""}`} />
              </button>
              <ul id={listId} hidden={!expanded} className="ml-[21px] mt-0.5 space-y-0.5 border-l border-line-strong pl-2">
                {e.children.map((c) => leaf(c, true))}
              </ul>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex items-center gap-2 px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
        Модули
        <span className="rounded-full bg-panel-3 px-1.5 py-px text-[10px] font-medium normal-case tracking-normal">скоро</span>
      </div>
      <ul className="space-y-0.5" aria-label="Будущие модули">
        {SOON.map(({ label, icon: Icon }) => (
          <li key={label} aria-disabled="true" title="Модуль появится в следующих этапах" className="flex h-9 cursor-default select-none items-center gap-3 rounded-xl px-3 text-[13px] leading-tight text-muted">
            <Icon className="h-[18px] w-[18px] shrink-0 opacity-70" strokeWidth={1.6} />
            {/* Одной строкой: раньше рядом стоял бейдж «скоро», подпись переносилась и «контроль» срезался
                внизу прокручиваемого меню. Теперь «скоро» — в заголовке блока, подписи помещаются целиком. */}
            <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/* ---------- свёрнутое меню: значки, подсказки и всплывающий список группы ---------- */

/**
 * Всплывашка справа от значка. position: fixed — список меню прокручивается
 * (overflow-y), и обычное absolute-позиционирование обрезалось бы.
 */
function useFloating<T extends HTMLElement>() {
  const anchor = useRef<T>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const place = useCallback(() => {
    const r = anchor.current?.getBoundingClientRect();
    if (r) setPos({ top: r.top, left: r.right });
  }, []);
  return { anchor, pos, place, clear: () => setPos(null) };
}

function RailTip({ label, top, left }: { label: string; top: number; left: number }) {
  return (
    <span role="tooltip" style={{ top: top + 4, left: left + 10 }} className="pointer-events-none fixed z-50 whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs font-medium text-surface shadow-lg">
      {label}
    </span>
  );
}

function RailLeaf({ leaf, badge }: { leaf: Leaf; badge?: BadgeInfo }) {
  const { anchor, pos, place, clear } = useFloating<HTMLAnchorElement>();
  const Icon = leaf.icon;
  const tip = badge?.title ? `${leaf.label} · ${badge.title}` : leaf.label;
  return (
    <li className="relative">
      <NavLink
        ref={anchor}
        to={leaf.to}
        end={leaf.end}
        aria-label={leaf.label}
        onMouseEnter={place}
        onMouseLeave={clear}
        onFocus={place}
        onBlur={clear}
        className={({ isActive }) => `${rowCls(isActive)} relative h-10 w-12 justify-center px-0`}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
        {badge && <BadgeView b={badge} compact />}
      </NavLink>
      {pos && <RailTip label={tip} {...pos} />}
    </li>
  );
}

function RailGroup({ group, badges }: { group: Group; badges: Record<string, BadgeInfo | undefined> }) {
  const { pathname } = useLocation();
  const { anchor, pos, place, clear } = useFloating<HTMLButtonElement>();
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const within = groupActive(pathname, group);
  const childBadge = group.children.map((c) => badges[c.to]).find(Boolean);
  const listId = `rail-group-${group.id}`;
  const Icon = group.icon;
  const open = () => {
    window.clearTimeout(timer.current);
    place();
  };
  const closeSoon = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(clear, 150);
  };
  useEffect(() => clear(), [pathname]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!pos) return;
    const onDown = (ev: MouseEvent) => {
      if (!anchor.current?.contains(ev.target as Node) && !panel.current?.contains(ev.target as Node)) clear();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        clear();
        anchor.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <li className="relative" data-group={group.id} onMouseEnter={open} onMouseLeave={closeSoon}>
      <button
        ref={anchor}
        type="button"
        aria-label={group.label}
        aria-expanded={!!pos}
        aria-controls={listId}
        aria-haspopup="true"
        onClick={() => {
          window.clearTimeout(timer.current);
          if (pos) clear();
          else place();
        }}
        onKeyDown={(ev) => {
          if (ev.key === "ArrowRight" || ev.key === "ArrowDown") {
            ev.preventDefault();
            open();
            window.setTimeout(() => panel.current?.querySelector("a")?.focus(), 0);
          }
        }}
        className={`${rowCls(within)} relative h-10 w-12 justify-center px-0`}
      >
        <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
        {childBadge && <BadgeView b={childBadge} compact />}
      </button>
      {pos && (
        // pl-2 — «мостик» между значком и списком, чтобы список не закрывался при переводе мыши
        <div
          ref={panel}
          id={listId}
          style={{ top: Math.max(8, Math.min(pos.top - 6, window.innerHeight - 56 - group.children.length * 40)), left: pos.left }}
          className="fixed z-50 pl-2"
          onBlur={(ev) => {
            if (!ev.currentTarget.contains(ev.relatedTarget as Node) && ev.relatedTarget !== anchor.current) clear();
          }}
        >
          <div className="min-w-[220px] rounded-2xl border border-line bg-card p-1.5 shadow-xl">
            <div className="px-3 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">{group.label}</div>
            <ul className="space-y-0.5">
              {group.children.map(({ to, label, icon: CIcon, end }) => (
                <li key={to}>
                  <NavLink to={to} end={end} className={({ isActive }) => `${rowCls(isActive)} h-9`}>
                    <CIcon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                    <span className="min-w-0 flex-1 whitespace-nowrap">{label}</span>
                    {badges[to] && <BadgeView b={badges[to]!} />}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </li>
  );
}

function RailNav() {
  const { me } = useSession();
  const entries = visibleEntries(me?.roles, useDraftsEnabled(me?.roles) === true);
  const badges = useBadges();
  return (
    <nav aria-label={t("nav.sections")} className="no-scrollbar flex-1 overflow-y-auto px-3 pb-3">
      <ul className="flex flex-col items-center gap-0.5">
        {entries.map((e) => (isGroup(e) ? <RailGroup key={e.id} group={e} badges={badges} /> : <RailLeaf key={e.to} leaf={e} badge={badges[e.to]} />))}
      </ul>
    </nav>
  );
}

function CollapseButton({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const label = collapsed ? t("nav.expand") : t("nav.collapse");
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={label}
      title={label}
      aria-pressed={collapsed}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-2 hover:bg-panel-3 hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
    >
      <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
    </button>
  );
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <img src={logoMark} alt={compact ? "ЗАПУСК · Администрирование" : ""} className="h-8 w-8 shrink-0" />
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="text-[15px] font-semibold tracking-tight text-ink">ЗАПУСК</div>
          <div className="text-[11px] text-muted">Администрирование</div>
        </div>
      )}
    </div>
  );
}

function Account({ compact = false }: { compact?: boolean }) {
  const { me } = useSession();
  const { anchor, pos, place, clear } = useFloating<HTMLButtonElement>();
  if (!me) return null;
  if (compact)
    return (
      <div className="flex flex-col items-center gap-1 border-t border-line p-3">
        <span
          title={`${me.name || me.email} · ${me.roles.map(roleLabel).join(", ")}`}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-panel-3 text-sm font-semibold text-ink"
        >
          {(me.name || me.email).trim().charAt(0).toUpperCase()}
        </span>
        <button
          ref={anchor}
          type="button"
          onClick={logout}
          aria-label="Выйти"
          onMouseEnter={place}
          onMouseLeave={clear}
          onFocus={place}
          onBlur={clear}
          className="flex h-10 w-12 items-center justify-center rounded-xl text-ink-2 hover:bg-panel-3"
        >
          <LogOut className="h-[18px] w-[18px]" strokeWidth={1.8} />
        </button>
        {pos && <RailTip label="Выйти" {...pos} />}
      </div>
    );
  return (
    <div className="border-t border-line p-3">
      <div className="rounded-xl px-3 py-2">
        <div className="truncate text-sm font-medium text-ink" title={me.email}>
          {me.name || me.email}
        </div>
        {me.name && <div className="truncate text-xs text-muted">{me.email}</div>}
        <div className="mt-1 line-clamp-2 text-xs text-muted">{me.roles.map(roleLabel).join(", ")}</div>
      </div>
      <button type="button" onClick={logout} className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-ink-2 hover:bg-panel-3">
        <LogOut className="h-[18px] w-[18px]" strokeWidth={1.8} /> Выйти
      </button>
    </div>
  );
}

export default function Layout({ children }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [collapsed, toggleCollapsed] = useCollapsed();
  const location = useLocation();
  return (
    <div className="flex min-h-screen bg-surface">
      {/* Боковое меню (десктоп): полное или свёрнутое до значков */}
      <div data-collapsed={collapsed ? "true" : "false"} className={`hidden shrink-0 bg-sidebar transition-[width] duration-150 lg:block ${collapsed ? "w-[72px]" : "w-[264px]"}`}>
        <aside className="sticky top-0 flex h-screen flex-col">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2 px-3 pb-3 pt-5">
              <Brand compact />
              <CollapseButton collapsed onToggle={toggleCollapsed} />
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pb-4 pl-6 pr-3 pt-5">
              <Brand />
              <CollapseButton collapsed={false} onToggle={toggleCollapsed} />
            </div>
          )}
          {collapsed ? <RailNav /> : <Nav />}
          <Account compact={collapsed} />
        </aside>
      </div>

      {/* Выдвижное меню (телефон/планшет) */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/35" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-[280px] max-w-[85vw] flex-col bg-sidebar shadow-xl">
            <div className="flex items-center justify-between px-5 pb-4 pt-4">
              <Brand />
              <button type="button" aria-label="Закрыть меню" onClick={() => setOpen(false)} className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-panel-3">
                <X className="h-5 w-5" />
              </button>
            </div>
            <Nav onNavigate={() => setOpen(false)} />
            <Account />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface/95 px-4 backdrop-blur lg:hidden">
          <button type="button" aria-label="Открыть меню" onClick={() => setOpen(true)} className="-ml-1 flex h-9 w-9 items-center justify-center rounded-full hover:bg-panel-2">
            <Menu className="h-5 w-5" />
          </button>
          <Brand />
        </header>
        <main key={location.pathname} className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children ?? <Outlet />}
        </main>
        <footer className="flex items-center gap-1.5 px-4 pb-4 text-xs text-subtle sm:px-6 lg:px-8">
          <Activity className="h-3.5 w-3.5" /> admin.zapusk.io · этап 1
        </footer>
      </div>
    </div>
  );
}
