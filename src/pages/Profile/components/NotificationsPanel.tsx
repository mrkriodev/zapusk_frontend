import { Bell, CheckCheck, Lightbulb } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useGetNotificationsQuery, useMarkAllNotificationsReadMutation, useMarkNotificationReadMutation } from "../../../api/repository/ListingsApi";
import type { AppNotification } from "../../../types/apiTypes/ListingTypes";
import { getLang, getLocale, t } from "../../../i18n/i18n";

const fmt = (v: string) =>
  new Date(v).toLocaleString(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const DOT: Record<string, string> = {
  "listing.published": "bg-success",
  "listing.changes": "bg-warning",
  "listing.rejected": "bg-danger",
  idea_status: "bg-warning",
  idea_reply: "bg-accent",
};

const isIdea = (n: AppNotification) => n.kind === "idea_status" || n.kind === "idea_reply";

const TITLE: Record<string, string> = {
  "listing.published": "Модель опубликована",
  "listing.changes": "Заявка на доработке",
  "listing.rejected": "Заявка отклонена",
};

/** Уведомления автора о решениях модерации (GET /notifications). Только для вошедших. */
export default function NotificationsPanel({ onOpenListing }: { onOpenListing: (listingId: string) => void }) {
  const { data, isLoading, isError, refetch } = useGetNotificationsQuery(getLang(), { pollingInterval: 60_000 });
  const [markRead] = useMarkNotificationReadMutation();
  const [markAll, { isLoading: markingAll }] = useMarkAllNotificationsReadMutation();
  const navigate = useNavigate();
  const items = data?.items ?? [];
  const unread = data?.unread ?? items.filter((n) => !n.read_at).length;

  const open = (n: AppNotification) => {
    if (!n.read_at) void markRead(n.id);
    // Статус идеи или ответ платформы — ведём в «Мои идеи»
    if (isIdea(n)) {
      navigate("/account/ideas");
      return;
    }
    const id = n.payload?.listing_id ?? n.link?.match(/#listing-(.+)$/)?.[1];
    if (id) onOpenListing(id);
  };

  return (
    <section aria-labelledby="notifications-title" className="mt-8">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 id="notifications-title" className="flex items-center gap-2 text-lg font-medium tracking-tight text-ink sm:text-xl">
          {t("Уведомления")}
          {unread > 0 && (
            <span aria-label={t("Непрочитанных: {n}", { n: unread })} className="rounded-full bg-accent-strong px-2 py-0.5 text-xs font-medium text-white">
              {unread}
            </span>
          )}
        </h2>
        {unread > 0 && (
          <button
            type="button"
            disabled={markingAll}
            onClick={() => void markAll()}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3 disabled:opacity-50"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            {t("Прочитать все")}
          </button>
        )}
      </div>

      {isLoading && <p className="text-sm text-muted">{t("Загрузка…")}</p>}
      {isError && (
        <div role="alert" className="flex items-center gap-3 rounded-2xl bg-danger-soft p-4 text-sm text-danger">
          {t("Не удалось загрузить уведомления.")}
          <button type="button" onClick={() => refetch()} className="rounded-full bg-card px-3 py-1 font-medium text-ink ring-1 ring-line">{t("Повторить")}</button>
        </div>
      )}
      {!isLoading && !isError && items.length === 0 && (
        <p className="flex items-center gap-2 rounded-2xl bg-panel p-4 text-sm text-muted ring-1 ring-line/70">
          <Bell className="h-4 w-4" strokeWidth={1.8} />
          {t("Уведомлений пока нет. Здесь появятся решения по вашим заявкам в Моделплейс и ответы на ваши идеи.")}
        </p>
      )}
      {items.length > 0 && (
        <ul className="divide-y divide-line/70 overflow-hidden rounded-2xl bg-panel ring-1 ring-line/70">
          {items.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => open(n)}
                className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-panel-2 ${n.read_at ? "" : "bg-card"}`}
              >
                {isIdea(n) ? (
                  <Lightbulb className={`mt-0.5 h-4 w-4 shrink-0 ${n.read_at ? "text-muted" : "text-warning"}`} strokeWidth={1.8} aria-hidden />
                ) : (
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read_at ? "bg-transparent ring-1 ring-line-strong" : DOT[n.kind] ?? "bg-accent"}`} aria-hidden />
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <span className={`text-sm text-ink ${n.read_at ? "" : "font-semibold"}`}>{TITLE[n.kind] ? t(TITLE[n.kind]) : n.title}</span>
                    <span className="text-xs text-muted">{fmt(n.created_at)}</span>
                    {!n.read_at && <span className="sr-only">{t("Не прочитано")}</span>}
                  </span>
                  {n.body && <span className="mt-1 block whitespace-pre-line break-words text-[13px] leading-relaxed text-ink-2">{n.body}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
