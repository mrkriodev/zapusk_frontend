import type { CreditBalance, CreditLedgerArgs, CreditLedgerPage } from "../../types/apiTypes/CreditsTypes";
import type { JsonFile } from "../../types/apiTypes/LabDnaTypes";
import { baseApi } from "../baseApi";

/** Кредиты пользователя (zapusk docs/contracts/credits_ledger.md, раздел 5): баланс и журнал только читаются.
 *  Запросы уходят, только когда features.credits_visible (раздел «Кредиты» в профиле). */
const fileName = (response: Response) => {
  const match = response.headers.get("content-disposition")?.match(/filename\*?=(?:UTF-8''|")?([^;"]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
};
const asFile = async (response: Response): Promise<JsonFile> => ({ blob: await response.blob(), fileName: fileName(response) });

export const creditsApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCreditBalance: builder.query<CreditBalance, void>({
      query: () => ({ url: "/credits/balance" }),
      providesTags: ["Credits"],
    }),
    /** Страница журнала: сортировка по id убыванию, следующая — before_id = next_before_id */
    getCreditLedger: builder.query<CreditLedgerPage, CreditLedgerArgs>({
      query: (params) => ({ url: "/credits/ledger", params }),
      providesTags: ["Credits"],
    }),
    downloadCreditLedger: builder.query<JsonFile, Omit<CreditLedgerArgs, "before_id" | "limit">>({
      query: (params) => ({ url: "/credits/ledger", params: { ...params, format: "csv", limit: 200 }, responseHandler: asFile }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetCreditBalanceQuery, useGetCreditLedgerQuery, useLazyGetCreditLedgerQuery, useLazyDownloadCreditLedgerQuery } = creditsApi;
