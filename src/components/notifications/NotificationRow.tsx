import { categoryMeta, relativeTime, titleOf, toneOf } from "../../notifications/meta";
import { t } from "../../i18n/i18n";
import type { AppNotification } from "../../types/apiTypes/NotificationTypes";

/**
 * Строка уведомления (ТЗ 12.12): иконка категории, заголовок, тело, относительное время с точной датой в title.
 * Непрочитанная — точка и фон (на странице фон у всей строки списка вместе с флажком). В панели тело в одну строку, на странице — целиком.
 */
export default function NotificationRow({ n, onOpen, full = false }: { n: AppNotification; onOpen: (n: AppNotification) => void; full?: boolean }) {
  const meta = categoryMeta(n);
  const Icon = meta.icon;
  const time = relativeTime(n.created_at);
  const unread = !n.read_at;
  const title = titleOf(n);
  return (
    <button
      type="button"
      data-testid="notif-item"
      data-unread={unread ? "yes" : undefined}
      data-category={meta.id}
      onClick={() => onOpen(n)}
      className={`flex w-full min-w-0 items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-panel-2 focus-visible:bg-panel-2 focus-visible:outline-none ${unread && !full ? "bg-accent-soft/40" : ""}`}
    >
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
      </span>
      <span aria-hidden="true" className={`mt-2 h-2 w-2 shrink-0 rounded-full ${unread ? "bg-accent" : "bg-transparent"}`} />
    </button>
  );
}
