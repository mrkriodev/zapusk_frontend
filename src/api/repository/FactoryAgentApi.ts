import { baseApi } from "../baseApi";
import type { Agent, AgentFact, AgentJob, AgentSource, FactStatus, FactType, ShareConsent, SourceKind, SourceStatus, UploadSourceInput } from "../../types/apiTypes/FactoryAgentTypes";

// Агент фабриканта, 1г-1 (контракт T47, §6.3): всё в пути организации, права проверяет сервер по членству и роли.
// Имена эндпоинтов с префиксом fab — чтобы не пересекаться с другими API (FemApi.getCapabilities уже был).
const agent = (org: string) => `/factory/orgs/${encodeURIComponent(org)}/agent`;
const list = <T,>(res: { items: T[] } | T[]) => (Array.isArray(res) ? res : (res?.items ?? []));

export const factoryAgentApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFabAgent: builder.query<Agent, string>({
      query: (org) => agent(org),
      providesTags: (_r, _e, org) => [{ type: "FabAgent", id: org }],
    }),

    putFabAgentSettings: builder.mutation<Agent, { org: string; enabled: boolean; password?: string }>({
      query: ({ org, ...body }) => ({ url: `${agent(org)}/settings`, method: "PUT", body }),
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
        body.append("title", fields.title);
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
      invalidatesTags: (_r, _e, { org }) => [{ type: "FabSources", id: org }],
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

    getFabFacts: builder.query<AgentFact[], { org: string; type?: FactType; status?: FactStatus }>({
      query: ({ org, ...params }) => ({ url: `${agent(org)}/facts`, params }),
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
} = factoryAgentApi;

/** Путь шаблона XLSX (скачивается через fetch с токеном) */
export const templatePath = (org: string, name: "machines" | "rates" | "constraints") => `${agent(org)}/templates/${name}.xlsx`;
