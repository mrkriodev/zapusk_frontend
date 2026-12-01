import { baseApi } from "../baseApi";
import type { CreateListingArgs, Listing, NotificationsResponse, UpdateListingArgs } from "../../types/apiTypes/ListingTypes";

// Моделплейс: заявки автора (POST/GET/PUT /listings, withdraw) и уведомления (ТЗ 12.10.1).
// Все ручки — только для вошедшего пользователя (иначе 401 auth_required).
export const listingsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getMyListings: builder.query<Listing[], void>({
      query: () => ({ url: "/listings" }),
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

    getNotifications: builder.query<NotificationsResponse, void>({
      query: () => ({ url: "/notifications", params: { limit: 50, offset: 0 } }),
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
