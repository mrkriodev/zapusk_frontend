import { baseApi } from "../baseApi";
import type {
  AccountPlans, AccountUsage, CreatePaymentBody, Payment, PaymentStatus, Refund, RefundQuote, Subscription,
} from "../../types/apiTypes/BillingTypes";

// T133: «Тарифный план». Использование и тарифы доступны всем (владелец — X-User-Id или аккаунт),
// платежи — только аккаунту и только когда на сервере включён BILLING_ENABLED (иначе 404 billing_disabled).
// T179: СБП Газпромбанка — экран оплаты (QR / диплинк, опрос статуса), подписка, автопродление и возврат.
const billingApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getAccountUsage: builder.query<AccountUsage, number | void>({
      query: (days) => `/account/usage?days=${days ?? 30}`,
      providesTags: ["Usage"],
    }),
    getAccountPlans: builder.query<AccountPlans, void>({
      query: () => "/account/plans",
      providesTags: ["Usage"],
    }),
    createPayment: builder.mutation<Payment, CreatePaymentBody | { plan?: string; product?: "plan" | "generation_pack" | "model_download" }>({
      query: (body) => ({ url: "/billing/payments", method: "POST", body }),
    }),
    /** T179: статус платежа для экрана оплаты (опрос — pollingInterval у компонента) */
    getBillingPayment: builder.query<Payment, string>({
      query: (id) => `/billing/payments/${encodeURIComponent(id)}`,
    }),
    /** Только мок-провайдер: завершить тестовый платёж (реальных денег нет) */
    completeMockPayment: builder.mutation<{ ok: boolean; status: PaymentStatus; changed: boolean; plan_applied: boolean }, { id: string; status: PaymentStatus }>({
      query: ({ id, status }) => ({ url: `/billing/mock/payments/${encodeURIComponent(id)}/complete`, method: "POST", body: { status } }),
      invalidatesTags: ["Usage", "Me", "Subscription"],
    }),
    getSubscription: builder.query<Subscription, void>({
      query: () => "/account/subscription",
      providesTags: ["Subscription"],
    }),
    disableAutorenew: builder.mutation<Subscription, void>({
      query: () => ({ url: "/account/subscription/autorenew", method: "POST", body: { enabled: false } }),
      invalidatesTags: ["Subscription"],
    }),
    /** Ссылка из письма за 3 дня до списания: без входа, по одноразовому токену */
    setRenewSeats: builder.mutation<Subscription, number>({
      query: (renew_seats) => ({ url: "/account/subscription/seats", method: "POST", body: { renew_seats } }),
      invalidatesTags: ["Subscription"],
    }),
    cancelAutorenewByToken: builder.mutation<{ canceled: boolean; already?: boolean; plan?: string; plan_title?: string; period_end?: string | null }, string>({
      query: (token) => ({ url: "/account/subscription/cancel-by-token", method: "POST", body: { token } }),
    }),
    /** Платежи, по которым можно подать заявление на возврат */
    getRefundablePayments: builder.query<{ items: Payment[]; total?: number }, void>({
      query: () => "/billing/payments?refundable=1",
      providesTags: ["Refunds"],
    }),
    getRefundQuote: builder.query<RefundQuote, string>({
      query: (paymentId) => `/billing/refunds/quote?payment_id=${encodeURIComponent(paymentId)}`,
      keepUnusedDataFor: 0,
    }),
    createRefund: builder.mutation<Refund, { quote_id: string; reason: string; confirm: boolean; disagree?: boolean }>({
      query: (body) => ({ url: "/billing/refunds", method: "POST", body }),
      invalidatesTags: ["Refunds", "Subscription"],
    }),
    getRefunds: builder.query<{ items: Refund[] }, void>({
      query: () => "/billing/refunds",
      providesTags: ["Refunds"],
    }),
  }),
});

export const {
  useGetAccountUsageQuery, useGetAccountPlansQuery, useCreatePaymentMutation, useCompleteMockPaymentMutation,
  useGetBillingPaymentQuery, useGetSubscriptionQuery, useDisableAutorenewMutation, useCancelAutorenewByTokenMutation, useGetRefundablePaymentsQuery,
  useGetRefundQuoteQuery, useCreateRefundMutation, useGetRefundsQuery, useSetRenewSeatsMutation,
} = billingApi;
