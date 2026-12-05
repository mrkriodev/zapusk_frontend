import { baseApi } from "../baseApi";
import { getLang, type Lang } from "../../i18n/i18n";
import type { NotificationsArgs, NotificationsResponse, UnreadCount } from "../../types/apiTypes/NotificationTypes";

// Уведомления «Колокольчик» (ТЗ 12.12). Только для вошедших.
// GET /notifications/unread-count — лёгкая ручка для значка; пока её нет на сервере (404/405),
// счётчик берётся из GET /notifications?unread=1&limit=1 (поле unread).
// GET /notifications — фильтры unread, category, cursor (или limit/offset); POST …/{id}/read, POST /read-all, DELETE /{id}.

// Сервер без unread-count: после первого 404/405 больше не спрашиваем до перезагрузки страницы
let lightMissing = false;
let lightKnown = false;
// DELETE /notifications/{id}: на dev ручки нет; после 404/405 кнопку «Удалить» прячем до перезагрузки
let deleteMissing = false;

/**
 * Удаление доступно: сервер этапа 1 (есть unread-count) и DELETE ещё не отвечал 404/405.
 * Пока счётчик не загружен — false, чтобы кнопка не мигала на старом сервере.
 */
export const canDeleteNotifications = () => lightKnown && !lightMissing && !deleteMissing;

export const FEED_PAGE = 20;
type FeedArgs = { lang: string; unread?: boolean; category?: string | null };
type FeedPage = { cursor: string | null; offset: number };

export const notificationsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getUnreadCount: builder.query<UnreadCount, void>({
      async queryFn(_arg, _api, _extra, baseQuery) {
        if (!lightMissing) {
          const light = await baseQuery("/notifications/unread-count");
          if (!light.error) {
            lightKnown = true;
            const d = light.data as Partial<UnreadCount> | null;
            if (typeof d?.unread === "number") return { data: { unread: d.unread, by_category: d.by_category ?? {} } };
          } else if (light.error.status === 404 || light.error.status === 405) {
            lightMissing = true;
            lightKnown = true;
          } else {
            return { error: light.error };
          }
        }
        const full = await baseQuery({ url: "/notifications", params: { lang: getLang(), unread: 1, limit: 1, offset: 0 } });
        if (full.error) return { error: full.error };
        const res = full.data as NotificationsResponse | null;
        return { data: { unread: res?.unread ?? (res?.items ?? []).filter((n) => !n.read_at).length, by_category: null } };
      },
      providesTags: ["Notifications"],
    }),

    getNotifications: builder.query<NotificationsResponse, NotificationsArgs>({
      query: ({ lang, limit, unread, category, cursor, offset }) => ({
        url: "/notifications",
        params: {
          lang,
          limit,
          ...(unread ? { unread: 1 } : {}),
          ...(category ? { category } : {}),
          ...(cursor ? { cursor } : { offset: offset ?? 0 }),
        },
      }),
      providesTags: ["Notifications"],
    }),

    /** Лента страницы «Уведомления»: страницы по 20, курсор сервера или offset; при сбросе тега перечитываются все страницы */
    getNotificationsFeed: builder.infiniteQuery<NotificationsResponse, FeedArgs, FeedPage>({
      infiniteQueryOptions: {
        initialPageParam: { cursor: null, offset: 0 },
        getNextPageParam: (last, _all, param) => {
          if (last.next_cursor) return { cursor: last.next_cursor, offset: 0 };
          if (last.next_cursor === null || last.items.length < FEED_PAGE) return undefined;
          return { cursor: null, offset: param.offset + last.items.length };
        },
      },
      query: ({ queryArg, pageParam }) => ({
        url: "/notifications",
        params: {
          lang: queryArg.lang,
          limit: FEED_PAGE,
          ...(queryArg.unread ? { unread: 1 } : {}),
          ...(queryArg.category ? { category: queryArg.category } : {}),
          ...(pageParam.cursor ? { cursor: pageParam.cursor } : { offset: pageParam.offset }),
        },
      }),
      providesTags: ["Notifications"],
    }),

    markNotificationRead: builder.mutation<void, string>({
      query: (id) => ({ url: `/notifications/${encodeURIComponent(id)}/read`, method: "POST" }),
      invalidatesTags: ["Notifications"],
    }),

    /** Все прочитанными; с category — только одной категории (контракт T157) */
    markAllNotificationsRead: builder.mutation<void, string | void>({
      query: (category) => ({ url: "/notifications/read-all", method: "POST", params: category ? { category } : undefined }),
      invalidatesTags: ["Notifications"],
    }),

    deleteNotification: builder.mutation<void, string>({
      async queryFn(id, _api, _extra, baseQuery) {
        const res = await baseQuery({ url: `/notifications/${encodeURIComponent(id)}`, method: "DELETE" });
        if (res.error) {
          // 405 или «маршрут не найден» (404 без кода уведомления) — ручки нет; 404 notification_not_found — уже удалено
          const detail = (res.error.data as { detail?: unknown } | undefined)?.detail;
          const code = typeof detail === "object" && detail ? (detail as { code?: string }).code : undefined;
          if (res.error.status === 405 || (res.error.status === 404 && code !== "notification_not_found")) deleteMissing = true;
          return { error: res.error };
        }
        return { data: undefined };
      },
      invalidatesTags: ["Notifications"],
    }),
  }),
});

export const {
  useGetUnreadCountQuery,
  useGetNotificationsQuery,
  useLazyGetNotificationsQuery,
  useGetNotificationsFeedInfiniteQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useDeleteNotificationMutation,
} = notificationsApi;

export type { Lang };
