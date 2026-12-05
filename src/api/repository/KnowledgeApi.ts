import { baseApi } from "../baseApi";

// Публичная статистика ядра знаний (контракт knowledge-admin §9).
// Путь без /v1: префикс входит в VITE_API_URL (на бою его добавляет прокси /api).
export type KnowledgeCollectionKey = "general" | "structural" | "thermodynamics" | "hydraulics" | "geometry";

export type KnowledgeSeriesPoint = {
  day: string;
  hit_at_k: number | null;
  mrr: number | null;
  points_total: number | null;
  /** Есть суточный срез за день; false — обработчик в этот день не работал */
  snapshot?: boolean;
  /** В этот день был прогон контрольного набора; иначе hit_at_k/mrr = null, а не копия прошлого */
  quality_measured?: boolean;
  /** Версия контрольного набора замера этого дня; на смене версии значения несопоставимы */
  dataset_version?: string | null;
  /** Вопросов в наборе замера этого дня */
  queries?: number | null;
};

export type KnowledgeStats = {
  /** Время сборки ответа */
  updated_at: string;
  /** Последнее изменение данных: источники, задания, срезы */
  data_updated_at?: string | null;
  points_total: number;
  latex_chunks: number;
  collections: { key: KnowledgeCollectionKey | string; name_ru?: string | null; points: number; latex: number; sources: number }[];
  sources_total: number;
  sources_public?: number;
  /** Публичные источники, впервые активированные за 30 дней (как recent_public_sources) */
  sources_added_30d: number;
  recent_public_sources: { title: string; year?: number | null; domain: string; activated_at: string }[];
  quality: {
    hit_at_k: number | null;
    mrr: number | null;
    top_k: number | null;
    /** Время последнего прогона контрольного набора */
    measured_at: string | null;
    /** Вопросов в контрольном наборе */
    queries?: number | null;
    /** Версия контрольного набора последнего замера */
    dataset_version?: string | null;
    series: KnowledgeSeriesPoint[];
  } | null;
  status: "ok" | "degraded" | "unavailable";
};

/** Граф кластеров ядра (GET /knowledge/graph): только агрегаты, без текстов и имён файлов. */
export type KnowledgeConceptType = "law" | "material" | "method" | "parameter";

export type KnowledgeGraphNode = {
  id: string;
  name_ru: string;
  name_en: string;
  name_zh?: string | null;
  type: KnowledgeConceptType;
  domain: string;
  /** Фрагментов ядра с кластером */
  fragments: number;
  sources: number;
  /** Коллекция → фрагментов */
  collections: Record<string, number>;
  /** Кластер ядра ZAPUSK, показанное ниже общего порога узла (от 3 фрагментов) */
  rare?: boolean;
  core?: boolean;
};

export type KnowledgeGraphEdge = { source: string; target: string; fragments: number; pmi: number; npmi: number; jaccard: number };

export type KnowledgeGraph = {
  /** empty — среза графа ещё нет */
  status: "ok" | "empty";
  meta: {
    /** Дата среза (МСК), YYYY-MM-DD */
    snapshot?: string;
    built_at?: string;
    dictionary_version?: string;
    dictionary_size?: number;
    fragments_scanned?: number;
    fragments_with_concept?: number;
    coverage?: number | null;
    coverage_by_collection?: Record<string, number | null>;
    sources?: number;
    min_node_fragments?: number;
    rare_min_fragments?: number;
  } | null;
  nodes: KnowledgeGraphNode[];
  edges: KnowledgeGraphEdge[];
};

export const knowledgeApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getKnowledgeStats: builder.query<KnowledgeStats, void>({
      query: () => ({ url: "/knowledge/stats" }),
      // Сервер кэширует ответ на 5 минут — чаще спрашивать незачем
      keepUnusedDataFor: 300,
    }),
    getKnowledgeGraph: builder.query<KnowledgeGraph, void>({
      query: () => ({ url: "/knowledge/graph" }),
      // Граф меняется раз в сутки (ночной срез); сервер отдаёт ETag и кэш на 5 минут
      keepUnusedDataFor: 600,
    }),
  }),
});

export const { useGetKnowledgeStatsQuery, useGetKnowledgeGraphQuery } = knowledgeApi;
