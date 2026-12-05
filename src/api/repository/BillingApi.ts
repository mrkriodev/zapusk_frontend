import { baseApi } from "../baseApi";
import type { AccountPlans, AccountUsage, Payment, PaymentStatus } from "../../types/apiTypes/BillingTypes";

// T133: «Тарифный план». Использование и тарифы доступны всем (владелец — X-User-Id или аккаунт),
// платежи — только аккаунту и только когда на сервере включён BILLING_ENABLED (иначе 404 billing_disabled).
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
    createPayment: builder.mutation<Payment, { plan?: string; product?: "plan" | "generation_pack" | "model_download" }>({
      query: (body) => ({ url: "/billing/payments", method: "POST", body }),
    }),
    /** Только мок-провайдер: завершить тестовый платёж (реальных денег нет) */
    completeMockPayment: builder.mutation<{ ok: boolean; status: PaymentStatus; changed: boolean; plan_applied: boolean }, { id: string; status: PaymentStatus }>({
      query: ({ id, status }) => ({ url: `/billing/mock/payments/${encodeURIComponent(id)}/complete`, method: "POST", body: { status } }),
      invalidatesTags: ["Usage", "Me"],
    }),
  }),
});

export const { useGetAccountUsageQuery, useGetAccountPlansQuery, useCreatePaymentMutation, useCompleteMockPaymentMutation } = billingApi;
