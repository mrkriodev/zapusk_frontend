import { Bell, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useGetUnreadCountQuery } from "../../../api/repository/NotificationsApi";
import { t } from "../../../i18n/i18n";

/** Вместо прежнего блока уведомлений — ссылка на Кабинет → «Уведомления» (ТЗ 12.12) */
export default function NotificationsLink() {
  const unread = useGetUnreadCountQuery().data?.unread ?? 0;
  return (
    <section aria-labelledby="notifications-title" className="mt-8">
      <Link to="/account/notifications" data-testid="profile-notifications-link"
        className="flex items-center gap-3 rounded-2xl bg-panel px-4 py-3.5 ring-1 ring-line/70 transition-colors hover:bg-panel-2">
        <Bell className={`h-5 w-5 shrink-0 ${unread > 0 ? "text-accent" : "text-ink-2"}`} fill={unread > 0 ? "currentColor" : "none"} strokeWidth={1.8} aria-hidden="true" />
        <h2 id="notifications-title" className="flex flex-1 items-center gap-2 text-base font-medium text-ink">
          {t("Уведомления")}
          {unread > 0 && (
            <span aria-label={t("Непрочитанных: {n}", { n: unread })} className="rounded-full bg-accent-strong px-2 py-0.5 text-xs font-medium text-white">{unread}</span>
          )}
        </h2>
        <span className="text-sm text-accent-text">{t("Все уведомления")}</span>
        <ChevronRight className="h-4 w-4 text-muted" strokeWidth={1.8} aria-hidden="true" />
      </Link>
    </section>
  );
}
