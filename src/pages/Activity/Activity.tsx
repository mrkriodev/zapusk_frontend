import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Box, ChevronRight, Factory, History, Lightbulb, LogIn, ShoppingBag, Store, UserPlus } from "lucide-react";
import { ACCOUNT_H1, ACCOUNT_INTRO } from "../../components/pageLayout";
import Layout from "../../components/Layout";
import { authStore, useAuth } from "../../auth/authStore";
import { getLang, getLocale, t } from "../../i18n/i18n";
import { useGetConversationsQuery } from "../../api/repository/ConversationsApi";
import { useGetMyListingsQuery } from "../../api/repository/ListingsApi";
import { useGetMyPurchaseRequestsQuery } from "../../api/repository/ModelplaceApi";
import { useGetMyIdeasQuery } from "../../api/repository/IdeasApi";
import { useGetActivityCadVersionsQuery, useGetActivityFactoryOrgsQuery } from "../../api/repository/ActivityApi";
import {
  ACTIVITY_KINDS, type ActivityEvent, type ActivityKind, type ActivityTone,
  factoryEvents, ideaEvents, listingEvents, objectEvents, purchaseEvents, sortEvents,
} from "./activity";

/** Сколько последних объектов опрашиваем за версиями CAD (по запросу на объект) */
const CAD_OBJECTS_LIMIT = 20;
const PAGE = 30;

const ICON: Record<ActivityKind, LucideIcon> = { objects: Box, listings: Store, purchases: ShoppingBag, ideas: Lightbulb, factory: Factory };
const TONE: Record<ActivityTone, string> = {
  accent: "bg-accent-soft text-accent-text",
  success: "bg-success-soft text-success",
  warning: "bg-warning-soft text-warning",
  danger: "bg-danger-soft text-danger",
  neutral: "bg-panel-2 text-ink-2",
};

const kindLabel = (kind: ActivityKind) => t(ACTIVITY_KINDS.find((k) => k.kind === kind)?.label ?? kind);

function Stat({ icon: Icon, label, value, hint, to, testId }: { icon: LucideIcon; label: string; value: string; hint?: string; to: string; testId: string }) {
  return (
    <Link to={to} data-testid={testId} className="group flex min-w-0 flex-col rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent">
      <span className="flex min-h-10 items-start gap-2 text-sm text-muted">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      </span>
      <span className="mt-1 text-2xl font-semibold tracking-tight text-ink">{value}</span>
      {hint && <span className="mt-0.5 text-xs text-muted">{hint}</span>}
    </Link>
  );
}

function EventRow({ e }: { e: ActivityEvent }) {
  const Icon = ICON[e.kind];
  const date = new Date(e.at);
  const when = date.toLocaleString(getLocale(), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <li>
      <Link to={e.to} state={e.state} data-testid="activity-event" data-kind={e.kind}
        className="flex items-start gap-3 rounded-2xl bg-panel p-4 ring-1 ring-line/70 transition-colors hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${TONE[e.tone]}`}>
          <Icon className="h-[18px] w-[18px]" strokeWidth={1.7} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs text-muted">{t(e.action)}</span>
          <span className="mt-0.5 block break-words text-[15px] font-medium text-ink">
            {e.badge && <span className="mr-1.5 text-muted">{e.badge}</span>}
            {e.title}
          </span>
          <span className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-muted">
            <span>{kindLabel(e.kind)}</span>·<time dateTime={e.at}>{when}</time>
          </span>
        </span>
        <ChevronRight className="mt-2 h-4 w-4 shrink-0 text-muted" strokeWidth={1.8} />
      </Link>
    </li>
  );
}

function GuestState() {
  return (
    <div data-testid="activity-guest" className="mt-6 flex flex-col items-center rounded-2xl bg-panel p-6 text-center ring-1 ring-line/70">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><History className="h-6 w-6" strokeWidth={1.6} /></span>
      <p className="mt-4 text-lg font-medium text-ink">{t("Войдите, чтобы увидеть историю активности")}</p>
      <p className="mt-1 max-w-md text-sm text-muted">{t("Здесь собраны ваши объекты и версии моделей, заявки в Моделплейс, запросы на покупку, идеи и заявки фабриканта.")}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        <button type="button" onClick={() => authStore.openDialog("login")} className="inline-flex items-center gap-1.5 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active">
          <LogIn className="h-4 w-4" strokeWidth={1.8} />
          {t("Войти")}
        </button>
        <button type="button" onClick={() => authStore.openDialog("register")} className="inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3">
          <UserPlus className="h-4 w-4" strokeWidth={1.8} />
          {t("Зарегистрироваться")}
        </button>
      </div>
    </div>
  );
}

export default function Activity() {
  const { token } = useAuth();
  const skip = !token;
  const lang = getLang();

  const convs = useGetConversationsQuery({ limit: 100, offset: 0 }, { skip });
  const listings = useGetMyListingsQuery(lang, { skip });
  const purchases = useGetMyPurchaseRequestsQuery(lang, { skip });
  const ideas = useGetMyIdeasQuery(undefined, { skip });
  const factory = useGetActivityFactoryOrgsQuery(undefined, { skip });

  const cadIds = useMemo(
    () => (convs.data?.items ?? []).filter((c) => c.current_version != null).slice(0, CAD_OBJECTS_LIMIT).map((c) => c.id),
    [convs.data],
  );
  const cad = useGetActivityCadVersionsQuery(cadIds, { skip: skip || cadIds.length === 0 });

  const [filter, setFilter] = useState<ActivityKind | "all">("all");
  const [shown, setShown] = useState(PAGE);

  const untitled = t("Без названия");
  const modelFallback = t("Модель");
  const orgFallback = t("Организация");
  const events = useMemo(() => sortEvents([
    ...objectEvents(convs.data?.items ?? [], cad.data?.byConversation ?? {}, untitled),
    ...listingEvents(listings.data ?? []),
    ...purchaseEvents(purchases.data ?? [], modelFallback),
    ...ideaEvents(ideas.data?.items ?? []),
    ...factoryEvents(factory.data ?? [], orgFallback),
  ]), [convs.data, cad.data, listings.data, purchases.data, ideas.data, factory.data, untitled, modelFallback, orgFallback]);

  const sources: { kind: ActivityKind; label: string; q: { isError: boolean; refetch: () => unknown } }[] = [
    { kind: "objects", label: t("Объекты"), q: convs },
    { kind: "objects", label: t("Версии моделей"), q: cad },
    { kind: "listings", label: t("Заявки в Моделплейс"), q: listings },
    { kind: "purchases", label: t("Запросы на покупку"), q: purchases },
    { kind: "ideas", label: t("Идеи"), q: ideas },
    { kind: "factory", label: t("Фабрика"), q: factory },
  ];
  const failed = sources.filter((s) => s.q.isError);
  const loading = !skip && [convs, listings, purchases, ideas, factory].some((q) => q.isLoading);
  const partialCad = (cad.data?.failed.length ?? 0) > 0;

  const counts = useMemo(() => {
    const c: Record<ActivityKind, number> = { objects: 0, listings: 0, purchases: 0, ideas: 0, factory: 0 };
    for (const e of events) c[e.kind] += 1;
    return c;
  }, [events]);
  const visible = filter === "all" ? events : events.filter((e) => e.kind === filter);

  const num = (n: number | undefined, isError: boolean, isLoading: boolean) => (isError ? "—" : isLoading || n === undefined ? "…" : n.toLocaleString(getLocale()));
  const objectsTotal = convs.data?.total ?? convs.data?.items.length;
  const withModel = convs.data?.items.filter((c) => c.current_version != null).length ?? 0;
  const published = (listings.data ?? []).filter((l) => l.status === "published" || !!l.published).length;

  return (
    <Layout liftContent={false}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-4xl">
          <h1 className={ACCOUNT_H1}>{t("История активности")}</h1>
          <p className={ACCOUNT_INTRO}>{t("Ваши объекты, версии моделей, заявки, запросы и идеи — по дате, от новых к старым.")}</p>

          {skip && <GuestState />}

          {!skip && (
            <>
              <section aria-label={t("Показатели")} className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-5">
                <Stat testId="stat-objects" icon={Box} label={t("Объекты")} to="/profile"
                  value={num(objectsTotal, convs.isError, convs.isLoading)}
                  hint={convs.data ? t("с моделью: {n}", { n: withModel }) : undefined} />
                <Stat testId="stat-listings" icon={Store} label={t("Заявки в Моделплейс")} to="/profile"
                  value={num(listings.data?.length, listings.isError, listings.isLoading)}
                  hint={listings.data ? t("опубликовано: {n}", { n: published }) : undefined} />
                <Stat testId="stat-purchases" icon={ShoppingBag} label={t("Запросы на покупку")} to="/account/purchases"
                  value={num(purchases.data?.length, purchases.isError, purchases.isLoading)} />
                <Stat testId="stat-ideas" icon={Lightbulb} label={t("Идеи")} to="/account/ideas"
                  value={num(ideas.data?.total ?? ideas.data?.items.length, ideas.isError, ideas.isLoading)} />
                <Stat testId="stat-factory" icon={Factory} label={t("Заявки фабриканта")} to="/factory/vendor"
                  value={num(factory.data?.length, factory.isError, factory.isLoading)} />
              </section>

              {(failed.length > 0 || partialCad) && (
                <div role="alert" data-testid="activity-partial" className="mt-4 flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-sm text-ink ring-1 ring-warning/30">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.7} />
                  <div className="min-w-0">
                    <p className="font-medium">{t("Часть истории не загрузилась")}</p>
                    <p className="mt-1 text-ink-2">
                      {failed.length > 0 ? t("Не удалось получить: {list}. Остальное показано ниже.", { list: failed.map((s) => s.label).join(", ") }) : null}
                      {failed.length > 0 && partialCad ? " " : null}
                      {partialCad && !cad.isError ? t("Версии части моделей не загрузились.") : null}
                    </p>
                    <button type="button" onClick={() => { failed.forEach((s) => s.q.refetch()); if (partialCad) cad.refetch(); }} className="mt-2 font-medium text-accent-text hover:underline">{t("Повторить")}</button>
                  </div>
                </div>
              )}

              <div role="group" aria-label={t("Тип события")} className="mt-6 flex flex-wrap gap-2">
                {([{ kind: "all" as const, label: "Все" }, ...ACTIVITY_KINDS]).map(({ kind, label }) => {
                  const n = kind === "all" ? events.length : counts[kind];
                  const active = filter === kind;
                  return (
                    <button key={kind} type="button" aria-pressed={active} onClick={() => { setFilter(kind); setShown(PAGE); }}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${active ? "bg-accent-strong text-white" : "bg-panel text-ink-2 ring-1 ring-line/70 hover:bg-panel-2"}`}>
                      {t(label)}
                      <span className={active ? "text-white/80" : "text-muted"}>{n}</span>
                    </button>
                  );
                })}
              </div>

              {loading && events.length === 0 && <p className="mt-8 text-sm text-muted">{t("Загрузка…")}</p>}

              {!loading && visible.length === 0 && (
                <div data-testid="activity-empty" className="mt-10 flex flex-col items-center text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-panel-2 text-ink-2"><History className="h-6 w-6" strokeWidth={1.6} /></span>
                  <p className="mt-4 text-lg font-medium text-ink">{filter === "all" ? t("Событий пока нет") : t("Событий этого типа пока нет")}</p>
                  <p className="mt-1 max-w-sm text-sm text-muted">{t("Создайте объект в Лаборатории — здесь появятся его версии, заявки и запросы.")}</p>
                  <Link to="/lab" className="mt-4 flex items-center gap-2 rounded-full bg-accent-strong px-5 py-2.5 text-sm font-medium text-white hover:bg-accent-strong-hover active:bg-accent-strong-active">
                    <Box className="h-4 w-4" strokeWidth={1.7} />
                    {t("Открыть Лабораторию")}
                  </Link>
                </div>
              )}

              {visible.length > 0 && (
                <>
                  <ul className="mt-4 space-y-2" aria-label={t("Лента событий")}>
                    {visible.slice(0, shown).map((e) => <EventRow key={e.id} e={e} />)}
                  </ul>
                  {visible.length > shown && (
                    <button type="button" onClick={() => setShown((n) => n + PAGE)} className="mx-auto mt-4 block rounded-full px-4 py-2 text-sm font-medium text-ink-2 ring-1 ring-line-strong hover:bg-panel-3">
                      {t("Показать ещё")}
                    </button>
                  )}
                  {(convs.data?.items.filter((c) => c.current_version != null).length ?? 0) > CAD_OBJECTS_LIMIT && (
                    <p className="mt-4 text-center text-xs text-muted">{t("Версии моделей показаны для {n} последних объектов.", { n: CAD_OBJECTS_LIMIT })}</p>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>
    </Layout>
  );
}
