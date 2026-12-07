import type {
  CadVersionsResponse,
  DownloadCadFileArgs,
  DownloadCadFileResult,
  JsonObject,
  ReviseCadArgs,
} from "../../types/apiTypes/CadTypes";
import type { JobAccepted } from "../../types/apiTypes/JobTypes";
import { baseApi } from "../baseApi";
import { getLang } from "../../i18n/i18n";
import { markMeshOnly } from "../../studio/access";

export const cadApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCadVersions: builder.query<CadVersionsResponse, string>({
      // T191: checks[].title и unit_label отчёта — на языке ?lang
      query: (conversationId) => ({ url: `/conversations/${conversationId}/cad`, params: { lang: getLang() } }),
      // T175: версия из PicoGK — в просмотр и миниатюру только облегчённая сетка
      transformResponse: (r: CadVersionsResponse) => { for (const c of r?.items ?? []) if (c.generation_report?.geometry?.engine === "picogk") markMeshOnly(c.conversation_id, c.version); return r; },
      providesTags: (_result, _error, conversationId) => [
        { type: "Cad", id: conversationId },
      ],
    }),

    downloadCadFile: builder.query<DownloadCadFileResult, DownloadCadFileArgs>({
      query: ({ conversationId, version, format }: DownloadCadFileArgs) => ({
        url: `/conversations/${conversationId}/cad/${version}/download`,
        params: {
          format,
        },
        responseHandler: async (response) => {
          const disposition = response.headers.get("content-disposition");
          const fileNameMatch = disposition?.match(/filename\*?=(?:UTF-8''|")?([^;"]+)/i);
          return {
            blob: await response.blob(),
            fileName: fileNameMatch?.[1] ? decodeURIComponent(fileNameMatch[1]) : undefined,
          };
        },
      }),
    }),

    getCadModelParams: builder.query<JsonObject, Omit<DownloadCadFileArgs, "format">>({
      query: ({ conversationId, version }) => ({
        url: `/conversations/${conversationId}/cad/${version}/download`,
        params: { format: "model_params" },
      }),
    }),

    reviseCad: builder.mutation<JobAccepted, ReviseCadArgs>({
      query: ({ conversationId, version, modelParams, femRunId }) => ({
        url: `/conversations/${conversationId}/cad/${version}/revise`,
        method: "POST",
        body: { model_params: modelParams, ...(femRunId ? { fem_run_id: femRunId } : {}) },
      }),
      invalidatesTags: (_result, _error, args) => [
        { type: "Conversations", id: args.conversationId },
        { type: "Messages", id: args.conversationId },
        { type: "Cad", id: args.conversationId },
        { type: "Jobs", id: args.conversationId },
      ],
    }),

    reviseCadByModelParams: builder.mutation<JobAccepted, JsonObject>({
      query: (modelParams) => ({
        url: "/cad/revise",
        method: "POST",
        body: { model_params: modelParams },
      }),
    }),
  }),
  
});

export const { 
    useGetCadVersionsQuery, 
    useLazyDownloadCadFileQuery,
    useLazyGetCadModelParamsQuery,
    useReviseCadMutation,
    useReviseCadByModelParamsMutation,
} = cadApi;
