import { baseApi } from "../api/baseApi";

// Серия вариантов формы (GET …/cad/{version}/design-series/{sid}). Подключается из ленивого чанка экрана серии.

export type SeriesAttempt = { status?: string; error?: string; reason?: string };

export type SeriesCandidate = {
  id: string;
  number: number;
  status: "ready" | "rejected" | string;
  family?: string;
  label?: string;
  /** template — по шаблону; fallback — имя исключения: шаблон подставлен вместо ответа модели */
  strategy?: string;
  fallback?: string;
  fallback_reason?: "model_busy" | "llm_unavailable" | "invalid_reply" | string;
  components_fallback?: string;
  attempts?: SeriesAttempt[];
  stock_replacements?: { part?: string }[];
  files: Partial<Record<"step" | "stl" | "model_params" | "recipe" | "preview" | "validation", string>>;
};

export type DesignSeries = {
  id: string;
  version: number;
  status: "queued" | "running" | "ready" | "partial" | "rejected" | "failed" | string;
  candidates: SeriesCandidate[];
  comparison: string | null;
  selection: { candidate_id?: string; version?: number } | null;
};

export type SeriesArgs = { conversationId: string; version: number; seriesId: string };

export const seriesPath = ({ conversationId, version, seriesId }: SeriesArgs) =>
  `/conversations/${encodeURIComponent(conversationId)}/cad/${version}/design-series/${encodeURIComponent(seriesId)}`;

export const designSeriesApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getDesignSeries: builder.query<DesignSeries, SeriesArgs>({
      query: (args) => seriesPath(args),
      providesTags: (_r, _e, args) => [{ type: "Cad", id: args.conversationId }],
    }),
  }),
});

export const { useGetDesignSeriesQuery } = designSeriesApi;
