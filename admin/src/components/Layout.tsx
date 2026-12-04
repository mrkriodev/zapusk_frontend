import { useState, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Activity, Banknote, BookText, Bot, Boxes, ClipboardList, Factory, Gauge, Lightbulb, ListChecks, LogOut, Menu, MessageSquareText, ScrollText, ShieldCheck, ShoppingBag, SpellCheck, Store, Users, X, Library, Server,
} from "lucide-react";
import logoMark from "../../../src/assets/logo-mark.png";
import { api } from "../api";
import { canAccess, roleLabel, type Section } from "../roles";
import { session, useSession } from "../session";
import { useModerationCounts } from "../moderation";
import { useIdeaCounts } from "../ideas";
import { useFactoryCounts } from "../factory";
import { DOT, overallOf, useInfraStatus } from "../infra";

type Item = { to: string; label: string; icon: typeof Users; section: Section; end?: boolean };

const ITEMS: Item[] = [
  { to: "/", label: "Сводка", icon: Gauge, section: "dashboard", end: true },
  { to: "/users", label: "Пользователи", icon: Users, section: "users" },
  { to: "/objects", label: "Объекты", icon: Boxes, section: "objects" },
  { to: "/jobs", label: "Очередь заданий", icon: ListChecks, section: "jobs" },
  { to: "/moderation", label: "Модерация", icon: Store, section: "moderation" },
  { to: "/modelplace", label: "Моделплейс", icon: ShoppingBag, section: "modelplace" },
  { to: "/reasons", label: "Причины модерации", icon: BookText, section: "reasons" },
  { to: "/terms", label: "Словари автопроверки", icon: SpellCheck, section: "terms" },
  { to: "/factory", label: "Фабрика", icon: Factory, section: "factory" },
  { to: "/ideas", label: "Идеи", icon: Lightbulb, section: "ideas" },
  { to: "/idea-templates", label: "Шаблоны ответов", icon: MessageSquareText, section: "idea_templates" },
  { to: "/knowledge", label: "Ядро знаний", icon: Library, section: "knowledge" },
  { to: "/infra", label: "Инфраструктура", icon: Server, section: "infra" },
  { to: "/agents", label: "Агенты", icon: Bot, section: "agents" },
  { to: "/members", label: "Администраторы", icon: ShieldCheck, section: "members" },
  { to: "/audit", label: "Журнал", icon: ScrollText, section: "audit" },
];

const SOON: { label: string; icon: typeof Users }[] = [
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

function Nav({ onNavigate }: { onNavigate?: () => void }) {
  const { me } = useSession();
  const items = ITEMS.filter((i) => canAccess(me?.roles, i.section));
  const counts = useModerationCounts(canAccess(me?.roles, "moderation"));
  const ideas = useIdeaCounts(canAccess(me?.roles, "ideas"));
  const factory = useFactoryCounts(canAccess(me?.roles, "factory"));
  const infra = useInfraStatus(canAccess(me?.roles, "infra"));
  const ideasOpen = ideas ? ideas.submitted + ideas.in_review : 0;
  return (
    <nav aria-label="Разделы" className="thin-scroll flex-1 overflow-y-auto px-3 pb-3">
      <ul className="space-y-0.5">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to}>
            <NavLink
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-xl px-3 text-sm transition-colors ${isActive ? "bg-sidebar-active font-medium text-ink" : "text-ink-2 hover:bg-panel-3"}`
              }
            >
              <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.8} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {to === "/moderation" && counts && counts.pending > 0 && (
                <span
                  title={`На проверке: ${counts.pending}${counts.overdue ? `, просрочено: ${counts.overdue}` : ""}${counts.stop ? `, стоп по автопроверке: ${counts.stop}` : ""}`}
                  aria-label={`На проверке: ${counts.pending}`}
                  className={`ml-auto shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${counts.overdue || counts.stop ? "bg-danger-strong text-white" : "bg-accent-strong text-white"}`}
                >
                  {counts.pending}
                </span>
              )}
              {to === "/factory" && factory && factory.pending > 0 && (
                <span
                  title={`Заявок фабрикантов на проверке: ${factory.pending}${factory.overdue ? `, просрочено: ${factory.overdue}` : ""}`}
                  aria-label={`Заявок фабрикантов на проверке: ${factory.pending}`}
                  className={`ml-auto shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${factory.overdue ? "bg-danger-strong text-white" : "bg-accent-strong text-white"}`}
                >
                  {factory.pending}
                </span>
              )}
              {to === "/infra" && infra && (
                <span
                  data-testid="infra-dot"
                  data-status={infra}
                  title={`Платформа: ${overallOf(infra).label}`}
                  role="img"
                  aria-label={`Платформа: ${overallOf(infra).label}`}
                  className={`ml-auto h-2.5 w-2.5 shrink-0 rounded-full ${DOT[overallOf(infra).tone]}`}
                />
              )}
              {to === "/ideas" && ideas && ideasOpen > 0 && (
                <span
                  title={`Открытых идей: ${ideasOpen}${ideas.overdue ? `, без ответа больше 14 дней: ${ideas.overdue}` : ""}`}
                  aria-label={`Открытых идей: ${ideasOpen}`}
                  className={`ml-auto shrink-0 rounded-full px-1.5 py-px text-[11px] font-semibold tabular-nums ${ideas.overdue ? "bg-danger-strong text-white" : "bg-accent-strong text-white"}`}
                >
                  {ideasOpen}
                </span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      <div className="mt-5 px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">Модули</div>
      <ul className="space-y-0.5" aria-label="Будущие модули">
        {SOON.map(({ label, icon: Icon }) => (
          <li key={label} aria-disabled="true" title="Модуль появится в следующих этапах" className="flex min-h-9 cursor-default select-none items-center gap-3 rounded-xl px-3 py-1.5 text-[13px] leading-tight text-muted">
            <Icon className="h-[18px] w-[18px] shrink-0 opacity-70" strokeWidth={1.6} />
            <span className="min-w-0 flex-1">{label}</span>
            <span className="shrink-0 rounded-full bg-panel-3 px-1.5 py-px text-[10px] font-medium text-muted">скоро</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <img src={logoMark} alt="" className="h-8 w-8" />
      <div className="leading-tight">
        <div className="text-[15px] font-semibold tracking-tight text-ink">ЗАПУСК</div>
        <div className="text-[11px] text-muted">Администрирование</div>
      </div>
    </div>
  );
}

function Account() {
  const { me } = useSession();
  if (!me) return null;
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
  const location = useLocation();
  return (
    <div className="flex min-h-screen bg-surface">
      {/* Боковое меню (десктоп) */}
      <div className="hidden w-[264px] shrink-0 bg-sidebar lg:block">
        <aside className="sticky top-0 flex h-screen flex-col">
          <div className="px-6 pb-4 pt-5">
            <Brand />
          </div>
          <Nav />
          <Account />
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
