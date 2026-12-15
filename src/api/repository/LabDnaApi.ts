import type { CadVersionArgs, JsonFile, ModelPassport, RestoreCadResponse } from "../../types/apiTypes/LabDnaTypes";
import { baseApi } from "../baseApi";
import { getLang } from "../../i18n/i18n";

/** C1–C3 Лаборатории (zapusk #224, docs/contracts/lab_dna_passport.md). LLM не вызывается ни одной ручкой. */
const fileName = (response: Response) => {
  const match = response.headers.get("content-disposition")?.match(/filename\*?=(?:UTF-8''|")?([^;"]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
};
const asFile = async (response: Response): Promise<JsonFile> => ({ blob: await response.blob(), fileName: fileName(response) });

export const labDnaApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** C2: паспорт модели — собирается сервером при чтении; заголовки проверок на языке ?lang */
    getCadPassport: builder.query<ModelPassport, CadVersionArgs>({
      query: ({ conversationId, version }) => ({ url: `/conversations/${conversationId}/cad/${version}/passport`, params: { lang: getLang() } }),
      providesTags: (_r, _e, { conversationId }) => [{ type: "Cad", id: conversationId }],
    }),
    /** C1: ДНК изделия (zapusk.dna/1) вложением dna_v{N}.json */
    downloadDna: builder.query<JsonFile, CadVersionArgs>({
      query: ({ conversationId, version }) => ({ url: `/conversations/${conversationId}/cad/${version}/dna`, params: { download: 1 }, responseHandler: asFile }),
      keepUnusedDataFor: 0,
    }),
    /** C2: паспорт JSON вложением passport_v{N}.json */
    downloadPassport: builder.query<JsonFile, CadVersionArgs>({
      query: ({ conversationId, version }) => ({ url: `/conversations/${conversationId}/cad/${version}/passport`, params: { download: 1, lang: getLang() }, responseHandler: asFile }),
      keepUnusedDataFor: 0,
    }),
    /** C3: возврат — новая версия v(max+1), копия vN без перегенерации; только автор */
    restoreCadVersion: builder.mutation<RestoreCadResponse, CadVersionArgs>({
      query: ({ conversationId, version }) => ({ url: `/conversations/${conversationId}/cad/${version}/restore`, method: "POST" }),
      invalidatesTags: (_r, e, { conversationId }) => e ? [] : [
        { type: "Cad", id: conversationId },
        { type: "Messages", id: conversationId },
        { type: "Conversations", id: conversationId },
      ],
    }),
  }),
});

export const { useGetCadPassportQuery, useLazyDownloadDnaQuery, useLazyDownloadPassportQuery, useRestoreCadVersionMutation } = labDnaApi;
