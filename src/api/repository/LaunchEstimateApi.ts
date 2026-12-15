import type { LaunchEstimate, LaunchEstimateArgs } from "../../types/apiTypes/LaunchEstimateTypes";
import type { JsonFile } from "../../types/apiTypes/LabDnaTypes";
import { baseApi } from "../baseApi";

/** C4 Лаборатории (zapusk #226, docs/contracts/lab_launch_estimate.md). Обе ручки только читают: ничего не списывают. */
const fileName = (response: Response) => {
  const match = response.headers.get("content-disposition")?.match(/filename\*?=(?:UTF-8''|")?([^;"]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : undefined;
};
const asFile = async (response: Response): Promise<JsonFile> => ({ blob: await response.blob(), fileName: fileName(response) });

export const launchEstimateApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    /** Оценка запуска: кредиты (ориентир 9.2.2), что израсходует запуск сейчас, срок. Только автор; остальным — 404.
     *  Устаревшая draft_revision — 409; следующий запрос уйдёт с новой ревизией черновика. */
    getLaunchEstimate: builder.query<LaunchEstimate, LaunchEstimateArgs>({
      query: ({ conversationId, draftRevision }) => ({
        url: `/conversations/${conversationId}/launch/estimate`,
        params: draftRevision != null ? { draft_revision: draftRevision } : undefined,
      }),
      providesTags: (_r, _e, { conversationId }) => [{ type: "Cad", id: conversationId }],
    }),
    /** ДНК черновика вложением dna_draft_r{N}.json */
    downloadDraftDna: builder.query<JsonFile, LaunchEstimateArgs>({
      query: ({ conversationId }) => ({ url: `/conversations/${conversationId}/dna/draft`, params: { download: 1 }, responseHandler: asFile }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetLaunchEstimateQuery, useLazyDownloadDraftDnaQuery } = launchEstimateApi;
