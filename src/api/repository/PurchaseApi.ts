import { baseApi } from "../baseApi";
import type { PaymentStatus } from "../../types/apiTypes/BillingTypes";

// Тарифы v2 (backend PR #131): разовая покупка скачивания версии модели на FREE.
// POST /billing/payments {product: "model_download", conversation_id, version}; статус — GET /billing/payments/{id}.

export type DownloadPurchaseInfo = {
  product: "model_download";
  plan: string;
  price_rub: number;
  currency?: "RUB";
  per?: string;
  formats?: string[];
  repeat_free?: boolean;
};

export type ProductPayment = {
  id: string;
  product?: string;
  plan?: string | null;
  cad_id?: string | null;
  amount_rub: number;
  currency: "RUB";
  provider: string;
  status: PaymentStatus;
  confirmation_url: string | null;
};

export type DownloadPaymentArgs = { conversationId: string; version: number };

const purchaseApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    createDownloadPayment: builder.mutation<ProductPayment, DownloadPaymentArgs>({
      query: ({ conversationId, version }) => ({
        url: "/billing/payments",
        method: "POST",
        body: { product: "model_download", conversation_id: conversationId, version },
      }),
    }),
    getPayment: builder.query<ProductPayment, string>({
      query: (id) => `/billing/payments/${encodeURIComponent(id)}`,
    }),
  }),
});

export const { useCreateDownloadPaymentMutation, useGetPaymentQuery } = purchaseApi;
