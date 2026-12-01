import { baseApi } from "../baseApi";

// Публичная статистика ядра знаний (контракт knowledge-admin §9).
// Путь без /v1: префикс входит в VITE_API_URL (на бою его добавляет прокси /api).
export type KnowledgeCollectionKey = "general" | "structural" | "thermodynamics" | "hydraulics" | "geometry";

export type KnowledgeStats = {
  updated_at: string;
  points_total: number;
  latex_chunks: number;
  collections: { key: KnowledgeCollectionKey | string; name_ru?: string | null; points: number; latex: number; sources: number }[];
  sources_total: number;
  sources_added_30d: number;
  recent_public_sources: { title: string; year?: number | null; domain: string; activated_at: string }[];
  quality: {
    hit_at_k: number | null;
    mrr: number | null;
    top_k: number;
    measured_at: string | null;
    series: { day: string; hit_at_k: number | null; mrr: number | null; points_total: number | null }[];
  } | null;
  status: "ok" | "degraded";
};

export const knowledgeApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getKnowledgeStats: builder.query<KnowledgeStats, void>({
      query: () => ({ url: "/knowledge/stats" }),
      // Сервер кэширует ответ на 5 минут — чаще спрашивать незачем
      keepUnusedDataFor: 300,
    }),
  }),
});

export const { useGetKnowledgeStatsQuery } = knowledgeApi;
