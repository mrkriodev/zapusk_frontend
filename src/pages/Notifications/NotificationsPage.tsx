import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bell, CheckCheck, LogIn, Trash2 } from "lucide-react";
import Layout from "../../components/Layout";
import NotificationRow from "../../components/notifications/NotificationRow";
import { useOpenNotification } from "../../notifications/useOpenNotification";
import { authStore, useAuth } from "../../auth/authStore";
import { getLang, t } from "../../i18n/i18n";
import {
  canDeleteNotifications,
  FEED_PAGE,
  useDeleteNotificationMutation,
  useGetNotificationsFeedInfiniteQuery,
  useGetUnreadCountQuery,
  useMarkAllNotificationsReadMutation,
  useMarkNotificationReadMutation,
} from "../../api/repository/NotificationsApi";
import { CATEGORIES, categoryOf, isServerCategory } from "../../notifications/meta";
import { broadcastNotificationsChanged } from "../../notifications/sync";
import type { NotificationCategory } from "../../types/apiTypes/NotificationTypes";

type Status = "all" | "unread" | "read";

const primary = "inline-flex items-center gap-2 rounded-full bg-accent-strong px-4 py-2 text-sm font-medium text-white hover:bg-accent-strong-hover";
// «Прочитать все» неактивна — серая без прозрачности, как в панели Колокольчика
const ghostBase = "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium ring-1 ring-line hover:bg-panel-2 disabled:cursor-default disabled:hover:bg-transparent";
const ghost = `${ghostBase} disabled:opacity-50`;

/** Кабинет → «Уведомления» (ТЗ 12.12): лента с подгрузкой, фильтры, пакетные действия. Хранятся 180 дней. */
export default function NotificationsPage() {
  const { token } = useAuth();
  return (
    <Layout title={t("Уведомления")}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-3xl pt-4">
          <p className="text-[15px] text-muted">{t("События Лаборатории, Моделплейса, Фабрики и аккаунта. Уведомления хранятся 180 дней.")}</p>
          {token ? <Feed /> : (
            <div data-testid="notif-page-login" className="mt-6 rounded-2xl bg-panel p-5 ring-1 ring-line/70">
              <p className="text-sm text-ink">{t("Войдите, чтобы видеть уведомления.")}</p>
              <button type="button" onClick={() => authStore.openDialog("login")} className={`${primary} mt-3`}><LogIn className="h-4 w-4" strokeWidth={1.8} />{t("Войти")}</button>
            </div>
          )}
        </div>
      </main>
    </Layout>
  );
}

function Feed() {
  const [category, setCategoryRaw] = useState<NotificationCategory | "">("");
  const [status, setStatusRaw] = useState<Status>("all");
  const [want, setWant] = useState(1);
  const feed = useGetNotificationsFeedInfiniteQuery({ lang: getLang(), unread: status === "unread" || undefined, category: isServerCategory(category) ? category : null });
  const counts = useGetUnreadCountQuery().data;
  const unread = counts?.unread ?? 0;
  // «Прочитать все» при выбранной категории — только её (POST /read-all?category=)
  const scoped = isServerCategory(category);
  const byCat = counts?.by_category ?? null;
  const unreadHere = scoped && byCat ? byCat[category] ?? 0 : unread;
  // «Другое» и старый сервер: read-all?category= нельзя — отмечаем загруженные строки по одной
  const localRead = category !== "" && (!scoped || !byCat);
  // До бэкенда T157 (нет DELETE) кнопку «Удалить» не показываем; признак — ответ unread-count и прошлые 404/405
  const canDelete = canDeleteNotifications();
  const [markRead] = useMarkNotificationReadMutation();
  const [remove] = useDeleteNotificationMutation();
  const [markAll, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();
  const { open, unavailable, checking } = useOpenNotification();

  // Сервер этапа 1 фильтрует сам; старый — нет, поэтому дофильтровываем на клиенте
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages ?? []).flatMap((p) => p.items).filter((n) => {
      if (seen.has(n.id)) return false;
      seen.add(n.id);
      if (category && categoryOf(n) !== category) return false;
      if (status === "unread" && n.read_at) return false;
      if (status === "read" && !n.read_at) return false;
      return true;
    });
  }, [feed.data, category, status]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Выбор живёт только для видимых строк
  const picked = items.filter((n) => selected.has(n.id));

  // Смена фильтра сбрасывает выбор и подтверждение удаления
  const setCategory = (v: NotificationCategory | "") => { setCategoryRaw(v); setSelected(new Set()); setConfirmDelete(false); setWant(1); };
  const setStatus = (v: Status) => { setStatusRaw(v); setSelected(new Set()); setConfirmDelete(false); setWant(1); };

  const toggle = (id: string) => setSelected((s) => {
    const next = new Set(s);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const allPicked = items.length > 0 && picked.length === items.length;

  const batchRead = async () => {
    setBusy(true); setError(null);
    const res = await Promise.allSettled(picked.filter((n) => !n.read_at).map((n) => markRead(n.id).unwrap()));
    setBusy(false);
    if (res.some((r) => r.status === "rejected")) setError(t("Не все уведомления удалось отметить прочитанными. Попробуйте ещё раз."));
    else setSelected(new Set());
    broadcastNotificationsChanged("read");
  };
  const batchDelete = async () => {
    setBusy(true); setError(null); setConfirmDelete(false);
    const res = await Promise.allSettled(picked.map((n) => remove(n.id).unwrap()));
    setBusy(false);
    if (res.some((r) => r.status === "rejected")) setError(t("Не удалось удалить уведомления. Попробуйте позже."));
    else setSelected(new Set());
    broadcastNotificationsChanged("delete");
  };
  const readAll = async () => {
    setError(null);
    try {
      if (localRead) {
        await Promise.all(items.filter((n) => !n.read_at).map((n) => markRead(n.id).unwrap()));
      } else {
        await markAll(scoped ? category : undefined).unwrap();
      }
      broadcastNotificationsChanged("read-all");
    } catch {
      setError(t("Не удалось отметить уведомления прочитанными. Попробуйте ещё раз."));
    }
  };

  // Подгрузка: want — сколько «экранов» по 20 строк нужно показать. Старый сервер не фильтрует категорию
  // и «прочитанные», поэтому страницы догружаются, пока отфильтрованных строк меньше want × 20.
  const { hasNextPage, isFetching, isFetchingNextPage, fetchNextPage } = feed;
  const short = items.length < want * FEED_PAGE;
  useEffect(() => {
    if (short && hasNextPage && !isFetching && !feed.isError) void fetchNextPage();
  }, [short, hasNextPage, isFetching, feed.isError, fetchNextPage]);
  const loadMore = () => setWant(Math.floor(items.length / FEED_PAGE) + 1);
  const filling = short && hasNextPage && !feed.isError;

  const sentinel = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef(loadMore);
  useEffect(() => { loadMoreRef.current = loadMore; });
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasNextPage || filling || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) loadMoreRef.current();
    }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, filling]);

  const statusBtn = (s: Status, label: string) => (
    <button key={s} type="button" data-testid={`notif-status-${s}`} aria-pressed={status === s} onClick={() => setStatus(s)}
      className={`rounded-full px-3 py-1 text-[13px] transition-colors ${status === s ? "bg-ink text-surface" : "text-ink-2 hover:bg-panel-2"}`}>{label}</button>
  );

  return (
    <div className="mt-5 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <span>{t("Категория")}</span>
          <select data-testid="notif-category" value={category} onChange={(e) => setCategory(e.target.value as NotificationCategory | "")}
            className="rounded-lg bg-card px-2.5 py-1.5 text-sm text-ink ring-1 ring-line focus:outline-none focus:ring-2 focus:ring-accent">
            <option value="">{t("Все категории")}</option>
            {CATEGORIES.map((c) => {
              const n = c.id === "other" ? 0 : counts?.by_category?.[c.id] ?? 0;
              return <option key={c.id} value={c.id}>{n > 0 ? `${t(c.label)} · ${n}` : t(c.label)}</option>;
            })}
          </select>
        </label>
        <div role="group" aria-label={t("Статус")} className="flex gap-1">
          {statusBtn("all", t("Все"))}
          {statusBtn("unread", t("Непрочитанные"))}
          {statusBtn("read", t("Прочитанные"))}
        </div>
        <button type="button" data-testid="notif-page-read-all" onClick={readAll} disabled={markingAll || (localRead ? !items.some((n) => !n.read_at) : unreadHere === 0)} className={`${ghostBase} ml-auto text-accent-text disabled:text-subtle`}>
          <CheckCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />{localRead ? t("Прочитать показанные") : t("Прочитать все")}
        </button>
      </div>

      <section aria-label={t("Лента уведомлений")} className="overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
        <div className="flex flex-wrap items-center gap-2 border-b border-line/70 px-4 py-2.5">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" data-testid="notif-select-all" checked={allPicked} disabled={items.length === 0}
              onChange={() => setSelected(allPicked ? new Set() : new Set(items.map((n) => n.id)))} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
            {picked.length > 0 ? t("Выбрано: {n}", { n: picked.length }) : t("Выбрать все")}
          </label>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" data-testid="notif-batch-read" onClick={batchRead} disabled={busy || !picked.some((n) => !n.read_at)} className={ghost}>
              <CheckCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />{t("Прочитать")}
            </button>
            {!canDelete ? null : confirmDelete ? (
              <span className="flex items-center gap-1.5" data-testid="notif-delete-confirm">
                <span className="text-[13px] text-ink">{t("Удалить выбранные?")}</span>
                <button type="button" data-testid="notif-delete-yes" onClick={batchDelete} className={`${ghost} text-danger`}>{t("Удалить")}</button>
                <button type="button" onClick={() => setConfirmDelete(false)} className={ghost}>{t("Отмена")}</button>
              </span>
            ) : (
              <button type="button" data-testid="notif-batch-delete" onClick={() => setConfirmDelete(true)} disabled={busy || picked.length === 0} className={`${ghost} text-danger`}>
                <Trash2 className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />{t("Удалить")}
              </button>
            )}
          </div>
        </div>

        {error && <p role="alert" data-testid="notif-page-action-error" className="border-b border-line/70 bg-danger-soft px-4 py-2.5 text-sm text-danger">{error}</p>}

        {feed.isLoading || (items.length === 0 && filling) ? (
          <p className="px-4 py-6 text-sm text-muted">{t("Загрузка…")}</p>
        ) : feed.isError && !feed.data ? (
          <div role="alert" data-testid="notif-page-error" className="flex items-start gap-3 px-4 py-6 text-sm text-ink">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" strokeWidth={1.7} aria-hidden="true" />
            <div>
              <p className="font-medium">{t("Не удалось загрузить уведомления.")}</p>
              <button type="button" onClick={() => feed.refetch()} className="mt-1 font-medium text-accent-text hover:underline">{t("Повторить")}</button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div data-testid="notif-page-empty" className="flex flex-col items-center gap-2 px-4 py-12 text-center text-sm text-muted">
            <Bell className="h-8 w-8 text-subtle" strokeWidth={1.4} aria-hidden="true" />
            {category || status !== "all" ? t("По этим условиям уведомлений нет") : t("Новых уведомлений нет")}
          </div>
        ) : (
          <ul data-testid="notif-page-list" className="divide-y divide-line/70">
            {items.map((n) => (
              <li key={n.id} className={`flex items-stretch ${n.read_at ? "" : "bg-accent-soft/40"}`}>
                <label className="flex shrink-0 cursor-pointer items-start pl-4 pt-4">
                  <span className="sr-only">{t("Выбрать")}</span>
                  <input type="checkbox" data-testid="notif-select" checked={selected.has(n.id)} onChange={() => toggle(n.id)} className="h-4 w-4 accent-[var(--color-accent-strong)]" />
                </label>
                <div className="min-w-0 flex-1"><NotificationRow n={n} onOpen={(x) => void open(x)} unavailable={unavailable === n.id} busy={checking === n.id} full /></div>
              </li>
            ))}
          </ul>
        )}

        {hasNextPage && (
          <div ref={sentinel} className="border-t border-line/70 px-4 py-3 text-center">
            <button type="button" data-testid="notif-more" onClick={loadMore} disabled={isFetchingNextPage || filling} className={ghost}>
              {isFetchingNextPage || filling ? t("Загрузка…") : t("Показать ещё")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
