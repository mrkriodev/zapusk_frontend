import { baseApi } from "../baseApi";
import type { Lang } from "../../i18n/i18n";
import type { CreateListingArgs, Listing, NotificationsResponse, UpdateListingArgs } from "../../types/apiTypes/ListingTypes";

// Моделплейс: заявки автора (POST/GET/PUT /listings, withdraw) и уведомления (ТЗ 12.10.1).
// Все ручки — только для вошедшего пользователя (иначе 401 auth_required).
// GET-ручки принимают язык интерфейса (?lang=): на нём сервер отдаёт тексты причин и уведомлений.
// Язык входит в ключ кэша, поэтому при смене языка данные запрашиваются заново.
export const listingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyListings: builder.query<Listing[], Lang>({
      query: (lang) => ({ url: "/listings", params: { lang } }),
      transformResponse: (res: Listing[] | { items: Listing[] }) => (Array.isArray(res) ? res : (res?.items ?? [])),
      providesTags: ["Listings"],
    }),

    createListing: builder.mutation<Listing, CreateListingArgs>({
      query: (body) => ({ url: "/listings", method: "POST", body }),
      invalidatesTags: ["Listings"],
    }),

    updateListing: builder.mutation<Listing, UpdateListingArgs>({
      query: ({ id, ...body }) => ({ url: `/listings/${encodeURIComponent(id)}`, method: "PUT", body }),
      invalidatesTags: ["Listings"],
    }),

    withdrawListing: builder.mutation<Listing, string>({
      query: (id) => ({ url: `/listings/${encodeURIComponent(id)}/withdraw`, method: "POST" }),
      invalidatesTags: ["Listings"],
    }),

    getNotifications: builder.query<NotificationsResponse, Lang>({
      query: (lang) => ({ url: "/notifications", params: { lang, limit: 50, offset: 0 } }),
      providesTags: ["Notifications"],
    }),

    markNotificationRead: builder.mutation<void, string>({
      query: (id) => ({ url: `/notifications/${encodeURIComponent(id)}/read`, method: "POST" }),
      invalidatesTags: ["Notifications"],
    }),

    markAllNotificationsRead: builder.mutation<void, void>({
      query: () => ({ url: "/notifications/read-all", method: "POST" }),
      invalidatesTags: ["Notifications"],
    }),
  }),
});

export const {
  useGetMyListingsQuery,
  useCreateListingMutation,
  useUpdateListingMutation,
  useWithdrawListingMutation,
  useGetNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
} = listingsApi;

/** Код ошибки сервера из ответа {detail: {code}} */
export const errorCode = (err: unknown): string | undefined => {
  const e = err as { status?: number | string; data?: { detail?: { code?: string } | string } };
  const d = e?.data?.detail;
  return typeof d === "object" && d ? d.code : undefined;
};
export const errorStatus = (err: unknown): number | string | undefined => (err as { status?: number | string })?.status;
