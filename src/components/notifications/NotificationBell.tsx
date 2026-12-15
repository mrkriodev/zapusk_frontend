import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CheckCheck, X } from "lucide-react";
import { getLang, t } from "../../i18n/i18n";
import { useAuth } from "../../auth/authStore";
import {
  useGetNotificationsQuery,
  useGetUnreadCountQuery,
  useMarkAllNotificationsReadMutation,
} from "../../api/repository/NotificationsApi";
import { badgeText, bellLabel } from "../../notifications/meta";
import { useOpenNotification } from "../../notifications/useOpenNotification";
import { broadcastNotificationsChanged, useNotificationsSync, usePageVisible } from "../../notifications/sync";
import RailTooltip from "../RailTooltip";
import NotificationRow from "./NotificationRow";

const POLL_MS = 30_000;
const PANEL_LIMIT = 20;

function Panel({ id, onClose, unread }: { id: string; onClose: (returnFocus: boolean) => void; unread: number }) {
  const [onlyUnread, setOnlyUnread] = useState(false);
  const list = useGetNotificationsQuery({ lang: getLang(), limit: PANEL_LIMIT, unread: onlyUnread || undefined }, { refetchOnMountOrArgChange: true });
  const [markAll, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();
  const { open, unavailable, checking } = useOpenNotification(useCallback(() => onClose(false), [onClose]));
  const items = (list.data?.items ?? []).filter((n) => !onlyUnread || !n.read_at);
  const headRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headRef.current?.focus(); }, []);

  const readAll = async () => {
    try {
      await markAll().unwrap();
      broadcastNotificationsChanged("read-all");
    } catch {
      /* счётчик не трогаем: он обновится по ответу сервера */
    }
  };

  const filterBtn = (on: boolean, label: string, testid: string) => (
    <button
      type="button"
      data-testid={testid}
      aria-pressed={onlyUnread === on}
      onClick={() => setOnlyUnread(on)}
      className={`rounded-full px-3 py-1 text-[13px] transition-colors ${onlyUnread === on ? "bg-ink text-surface" : "text-ink-2 hover:bg-panel-2"}`}
    >{label}</button>
  );

  return (
    <div
      id={id}
      role="dialog"
      aria-labelledby={`${id}-title`}
      data-testid="notif-panel"
      className="notif-sheet fixed inset-0 z-[70] flex flex-col bg-card text-ink sm:absolute sm:inset-auto sm:right-0 sm:top-11 sm:max-h-[min(560px,calc(var(--app-h,100dvh)-5rem))] sm:w-[380px] sm:rounded-2xl sm:shadow-xl sm:ring-1 sm:ring-line"
    >
      <div className="flex items-center gap-2 border-b border-line px-4 pb-2 pt-3">
        <h2 id={`${id}-title`} ref={headRef} tabIndex={-1} className="flex-1 text-base font-medium focus:outline-none">{t("Уведомления")}</h2>
        <button
          type="button"
          data-testid="notif-read-all"
          onClick={readAll}
          disabled={markingAll || unread === 0}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-accent-text hover:bg-panel-2 disabled:cursor-default disabled:text-subtle disabled:hover:bg-transparent"
        >
          <CheckCheck className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />{t("Прочитать все")}
        </button>
        <button type="button" onClick={() => onClose(true)} aria-label={t("Закрыть")} data-testid="notif-close" className="rounded-lg p-1.5 text-ink-2 hover:bg-panel-2 sm:hidden">
          <X className="h-5 w-5" strokeWidth={1.7} />
        </button>
      </div>
      <div role="group" aria-label={t("Фильтр уведомлений")} className="flex gap-1 px-3 py-2">
        {filterBtn(false, t("Все"), "notif-filter-all")}
        {filterBtn(true, t("Непрочитанные"), "notif-filter-unread")}
      </div>

      <div className="thin-scroll min-h-0 flex-1 overflow-y-auto">
        {list.isLoading || (list.isFetching && !list.data) ? (
          <p className="px-4 py-6 text-sm text-muted">{t("Загрузка…")}</p>
        ) : list.isError && !list.data ? (
          <div role="alert" data-testid="notif-error" className="flex items-start gap-2 px-4 py-6 text-sm text-ink">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.8} aria-hidden="true" />
            <div>
              <p>{t("Не удалось загрузить уведомления.")}</p>
              <button type="button" data-testid="notif-retry" onClick={() => list.refetch()} className="mt-1 font-medium text-accent-text hover:underline">{t("Повторить")}</button>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div data-testid="notif-empty" className="flex flex-col items-center gap-2 px-4 py-10 text-center text-sm text-muted">
            <Bell className="h-8 w-8 text-subtle" strokeWidth={1.4} aria-hidden="true" />
            {t("Новых уведомлений нет")}
          </div>
        ) : (
          <ul className="divide-y divide-line/70">
            {items.map((n) => <li key={n.id}><NotificationRow n={n} onOpen={(x) => void open(x)} unavailable={unavailable === n.id} busy={checking === n.id} /></li>)}
          </ul>
        )}
      </div>

      <div className="border-t border-line px-4 py-2.5 text-center">
        <Link to="/account/notifications" data-testid="notif-all-link" onClick={() => onClose(false)} className="text-sm font-medium text-accent-text hover:underline">{t("Все уведомления")}</Link>
      </div>
    </div>
  );
}

function BellButton() {
  const visible = usePageVisible();
  useNotificationsSync(true);
  // Опрос раз в 30 с только в активной вкладке; при возврате на вкладку — сразу
  const count = useGetUnreadCountQuery(undefined, { pollingInterval: visible ? POLL_MS : 0, skipPollingIfUnfocused: false });
  const total = count.data?.unread;
  const unread = total ?? 0;
  const { refetch } = count;
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (visible && !wasVisible.current) void refetch();
    wasVisible.current = visible;
  }, [visible, refetch]);

  // Покачивание и объявление — только когда счётчик вырос после первой загрузки
  const prev = useRef<number | null>(null);
  const [swing, setSwing] = useState(0);
  const [announce, setAnnounce] = useState("");
  useEffect(() => {
    if (total == null) return;
    if (prev.current != null && total > prev.current) {
      setSwing((k) => k + 1);
      setAnnounce(t("Новое уведомление. Непрочитанных: {n}", { n: total }));
    }
    prev.current = total;
  }, [total]);

  const [open, setOpen] = useState(false);
  const panelId = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) btnRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { e.preventDefault(); close(true); } };
    const onDown = (e: MouseEvent) => { if (boxRef.current && !boxRef.current.contains(e.target as Node)) close(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, close]);

  const label = bellLabel(unread);
  return (
    <div ref={boxRef} className="relative" data-testid="notif-bell-box">
      <RailTooltip label={t("Уведомления")} side="bottom-end">
        <button
          ref={btnRef}
          type="button"
          data-testid="notif-bell"
          data-unread={unread}
          aria-label={label}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((v) => !v)}
          className={`flex h-9 w-9 items-center justify-center rounded-full bg-surface ring-1 ring-line transition-colors hover:bg-panel-2 ${unread > 0 ? "text-accent" : "text-ink-2"}`}
        >
          <Bell
            key={swing}
            className={`h-[22px] w-[22px] ${swing > 0 ? "bell-swing" : ""}`}
            strokeWidth={1.8}
            fill={unread > 0 ? "currentColor" : "none"}
            aria-hidden="true"
          />
        </button>
      </RailTooltip>
      {unread > 0 && (
        <span
          data-testid="notif-badge"
          aria-hidden="true"
          className="pointer-events-none absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger-strong px-1 text-[11px] font-semibold leading-none text-white ring-2 ring-surface"
        >{badgeText(unread)}</span>
      )}
      <span className="sr-only" aria-live="polite" data-testid="notif-live">{announce}</span>
      {open && <Panel id={panelId} onClose={close} unread={unread} />}
    </div>
  );
}

/** «Колокольчик» в шапке слева от «Лампочки»; гостю не показывается */
export default function NotificationBell() {
  const { token } = useAuth();
  if (!token) return null;
  return <BellButton />;
}
