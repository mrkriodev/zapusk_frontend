import { baseApi } from "../baseApi";
import type { Agent, AgentActionsPage, AgentFact, AgentJob, AgentNote, AgentSource, FactType, ShareConsent, SourceKind, SourceStatus, UploadSourceInput } from "../../types/apiTypes/FactoryAgentTypes";

// Агент фабриканта, 1г-1 (контракт T47, §6.3): всё в пути организации, права проверяет сервер по членству и роли.
// Имена эндпоинтов с префиксом fab — чтобы не пересекаться с другими API (FemApi.getCapabilities уже был).
const agent = (org: string) => `/factory/orgs/${encodeURIComponent(org)}/agent`;
const list = <T,>(res: { items: T[] } | T[]) => (Array.isArray(res) ? res : (res?.items ?? []));
const share = (v: unknown) => (typeof v === "number" ? (v > 1 ? v / 100 : v) : null);

type RawAgent = Omit<Agent, "id" | "freshness" | "storage_bytes" | "quota_bytes"> & {
  agent_id?: string | null;
  metrics: Agent["metrics"] & { freshness?: Agent["freshness"] };
  storage?: { bytes?: number; quota_bytes?: number } | null;
};

/** Ответ GET agent → объект для экранов: полнота и покрытие сервер присылает в процентах (0–100),
 *  экраны работают с долями; freshness лежит в metrics, место — в storage{} */
export function normalizeAgent(raw: RawAgent): Agent {
  const { agent_id, storage, metrics, ...rest } = raw;
  const { freshness, ...m } = metrics ?? ({} as RawAgent["metrics"]);
  return {
    ...rest,
    id: agent_id ?? null,
    metrics: { ...m, completeness: share(m.completeness), coverage: share(m.coverage) },
    freshness: { expired_certificates: 0, expired_rates: 0, last_change_at: null, ...freshness },
    missing: raw.missing ?? [],
    counts: { ...raw.counts, sources: raw.counts?.sources ?? {}, facts: raw.counts?.facts ?? {}, chunks: raw.counts?.chunks ?? 0 },
    storage_bytes: storage?.bytes ?? 0,
    quota_bytes: storage?.quota_bytes ?? 1024 ** 3,
  };
}

/** Все статусы фактов, которые показываем во вкладках (по умолчанию сервер не отдаёт rejected) */
const FACT_STATUSES = "passport,confirmed,proposed,expired,rejected";

export const factoryAgentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFabAgent: builder.query<Agent, string>({
      query: (org) => agent(org),
      transformResponse: normalizeAgent,
      providesTags: (_r, _e, org) => [{ type: "FabAgent", id: org }],
    }),

    /** Любое изменение настроек — с паролем владельца */
    putFabAgentSettings: builder.mutation<Agent, { org: string; enabled: boolean; password: string }>({
      query: ({ org, ...body }) => ({ url: `${agent(org)}/settings`, method: "PUT", body }),
      transformResponse: normalizeAgent,
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabAgent", id: org }],
    }),

    getFabSources: builder.query<AgentSource[], { org: string; status?: SourceStatus; kind?: SourceKind }>({
      query: ({ org, ...params }) => ({ url: `${agent(org)}/sources`, params }),
      transformResponse: list<AgentSource>,
      providesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }],
    }),

    uploadFabSource: builder.mutation<{ source: AgentSource; job: AgentJob }, UploadSourceInput>({
      query: ({ org, file, ...fields }) => {
        const body = new FormData();
        body.append("file", file);
        body.append("kind", fields.kind);
        if (fields.title.trim()) body.append("title", fields.title.trim());
        body.append("rights_basis", fields.rights_basis);
        body.append("no_third_party_confidential", String(fields.no_third_party_confidential));
        return { url: `${agent(org)}/sources`, method: "POST", body };
      },
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }, { type: "FabAgent", id: org }],
    }),

    replaceFabSource: builder.mutation<{ source: AgentSource; job: AgentJob }, { org: string; id: string; file: File }>({
      query: ({ org, id, file }) => {
        const body = new FormData();
        body.append("file", file);
        return { url: `${agent(org)}/sources/${encodeURIComponent(id)}/replace`, method: "POST", body };
      },
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }, { type: "FabAgent", id: org }, { type: "FabFacts", id: org }],
    }),

    retryFabSource: builder.mutation<{ job: AgentJob }, { org: string; id: string }>({
      query: ({ org, id }) => ({ url: `${agent(org)}/sources/${encodeURIComponent(id)}/retry`, method: "POST" }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }, { type: "FabAgent", id: org }],
    }),

    deleteFabSource: builder.mutation<{ job?: AgentJob }, { org: string; id: string }>({
      query: ({ org, id }) => ({ url: `${agent(org)}/sources/${encodeURIComponent(id)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }, { type: "FabAgent", id: org }, { type: "FabFacts", id: org }],
    }),

    putFabSourceConsent: builder.mutation<AgentSource, { org: string; id: string; share_consent: ShareConsent; consent_version: string }>({
      query: ({ org, id, ...body }) => ({ url: `${agent(org)}/sources/${encodeURIComponent(id)}/consent`, method: "PUT", body }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }],
    }),

    getFabJob: builder.query<AgentJob, { org: string; id: string }>({
      query: ({ org, id }) => `${agent(org)}/jobs/${encodeURIComponent(id)}`,
    }),

    getFabFacts: builder.query<AgentFact[], { org: string; type?: FactType }>({
      query: ({ org, ...params }) => ({ url: `${agent(org)}/facts`, params: { ...params, status: FACT_STATUSES, limit: 500 } }),
      transformResponse: list<AgentFact>,
      providesTags: (_r, _e, { org }) => [{ type: "FabFacts", id: org }],
    }),

    confirmFabFact: builder.mutation<AgentFact, { org: string; id: string; value?: Record<string, unknown> }>({
      query: ({ org, id, value }) => ({ url: `${agent(org)}/facts/${encodeURIComponent(id)}/confirm`, method: "POST", body: value ? { value } : {} }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabFacts", id: org }, { type: "FabAgent", id: org }],
    }),

    rejectFabFact: builder.mutation<AgentFact, { org: string; id: string; reason: string }>({
      query: ({ org, id, reason }) => ({ url: `${agent(org)}/facts/${encodeURIComponent(id)}/reject`, method: "POST", body: { reason } }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabFacts", id: org }, { type: "FabAgent", id: org }],
    }),

    stopFabAgent: builder.mutation<Agent, { org: string }>({
      query: ({ org }) => ({ url: `${agent(org)}/stop`, method: "POST", body: {} }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabAgent", id: org }, { type: "FabActions", id: org }],
    }),

    /** Удаление всех данных агента: только владелец, пароль и слово подтверждения (CONFIRM_WORD) */
    purgeFabAgent: builder.mutation<{ job: AgentJob }, { org: string; password: string; confirm: string }>({
      query: ({ org, password, confirm }) => ({ url: `${agent(org)}/purge`, method: "POST", body: { password, confirm } }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabAgent", id: org }, { type: "FabSources", id: org }, { type: "FabFacts", id: org }, { type: "FabActions", id: org }],
    }),

    getFabActions: builder.query<AgentActionsPage, { org: string; action?: string; limit?: number; offset?: number }>({
      query: ({ org, action, limit = 50, offset = 0 }) => ({ url: `${agent(org)}/actions`, params: { ...(action ? { action } : {}), limit, offset } }),
      providesTags: (_r, _e, { org }) => [{ type: "FabActions", id: org }],
    }),

    getFabNote: builder.query<AgentNote, string>({
      query: (org) => `${agent(org)}/note`,
      providesTags: (_r, _e, org) => [{ type: "FabSources", id: org }],
    }),

    putFabNote: builder.mutation<{ source: AgentSource | null; job: AgentJob | null }, { org: string; text: string }>({
      query: ({ org, text }) => ({ url: `${agent(org)}/note`, method: "PUT", body: { text } }),
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }, { type: "FabAgent", id: org }],
    }),
  }),
});

export const {
  useGetFabAgentQuery,
  usePutFabAgentSettingsMutation,
  useGetFabSourcesQuery,
  useUploadFabSourceMutation,
  useReplaceFabSourceMutation,
  useRetryFabSourceMutation,
  useDeleteFabSourceMutation,
  usePutFabSourceConsentMutation,
  useGetFabJobQuery,
  useGetFabFactsQuery,
  useConfirmFabFactMutation,
  useRejectFabFactMutation,
  useGetFabNoteQuery,
  usePutFabNoteMutation,
  useStopFabAgentMutation,
  usePurgeFabAgentMutation,
  useGetFabActionsQuery,
} = factoryAgentApi;

/** Путь файла источника (скачивается через fetch с токеном) */
export const sourceFilePath = (org: string, id: string) => `${agent(org)}/sources/${encodeURIComponent(id)}/file`;

/** Путь шаблона XLSX (скачивается через fetch с токеном) */
export const templatePath = (org: string, name: "machines" | "rates" | "constraints") => `${agent(org)}/templates/${name}.xlsx`;
