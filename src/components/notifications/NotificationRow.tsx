import type { ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { categoryMeta, relativeTime, targetOf, titleOf, toneOf } from "../../notifications/meta";
import { t } from "../../i18n/i18n";
import type { AppNotification } from "../../types/apiTypes/NotificationTypes";

type Props = {
  n: AppNotification;
  onOpen: (n: AppNotification) => void;
  full?: boolean;
  /** Объект по ссылке пропал (контракт T157: «Объект недоступен») */
  unavailable?: boolean;
  busy?: boolean;
};

/**
 * Строка уведомления (ТЗ 12.12): иконка категории, заголовок, тело, относительное время с точной датой в title.
 * Непрочитанная — точка и фон (на странице фон у всей строки списка вместе с флажком).
 * В панели тело в одну строку, на странице — целиком. Без ссылки (link = null) строка не кликабельна.
 */
export default function NotificationRow({ n, onOpen, full = false, unavailable = false, busy = false }: Props) {
  const meta = categoryMeta(n);
  const Icon = meta.icon;
  const time = relativeTime(n.created_at);
  const unread = !n.read_at;
  const title = titleOf(n);
  const clickable = targetOf(n) != null;
  const base = `flex w-full min-w-0 items-start gap-3 px-4 py-3 text-left ${unread && !full ? "bg-accent-soft/40" : ""}`;
  const content: ReactNode = (
    <>
      <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-panel-2 ${toneOf(n)}`} title={t(meta.label)}>
        <Icon className="h-4 w-4" strokeWidth={1.8} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        {unread && <span className="sr-only">{t("Не прочитано")}. </span>}
        <span className="flex items-baseline gap-2">
          <span className={`min-w-0 flex-1 text-sm text-ink ${unread ? "font-medium" : ""} ${full ? "" : "truncate"}`}>{title}</span>
          <time dateTime={n.created_at} title={time.exact} className="shrink-0 text-xs text-muted">{time.text}</time>
        </span>
        {n.body && <span className={`mt-0.5 block text-[13px] text-ink-2 ${full ? "whitespace-pre-line" : "truncate"}`}>{n.body}</span>}
        {unavailable && (
          <span role="status" data-testid="notif-unavailable" className="mt-1 flex items-center gap-1.5 text-[13px] text-warning">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />{t("Объект недоступен")}
          </span>
        )}
      </span>
      <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${unread ? "bg-accent" : "bg-transparent"}`} />
    </>
  );
  const data = { "data-testid": "notif-item", "data-unread": unread ? "yes" : undefined, "data-category": meta.id };
  if (!clickable) return <div {...data} data-static="yes" className={base}>{content}</div>;
  return (
    <button type="button" {...data} onClick={() => onOpen(n)} aria-busy={busy || undefined}
      className={`${base} transition-colors hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-none ${busy ? "cursor-progress" : ""}`}>
      {content}
    </button>
  );
}
