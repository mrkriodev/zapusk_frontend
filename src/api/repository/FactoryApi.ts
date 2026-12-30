import { baseApi } from "../baseApi";
import { getLang } from "../../i18n/i18n";
import type {
  BankDetails, Capability, CapabilityInput, FactoryCatalog, InviteInfo, MyOrg, Org, OrgFile, OrgFileKind, OrgInvite, InnRequisites, OrgRequisites, OrgRole,
} from "../../types/apiTypes/FactoryTypes";

// Фабрика, подшаг 1а (контракт T46, 7.1 и 7.3): справочники, организация-фабрикант, сотрудники, паспорт.
// Права проверяет сервер по членству в организации; фронт только прячет недоступные кнопки.
const org = (id: string) => `/factory/orgs/${encodeURIComponent(id)}`;

export const factoryApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getFactoryCatalog: builder.query<FactoryCatalog, void>({
      query: () => ({ url: "/factory/catalog", params: { lang: getLang() } }),
      keepUnusedDataFor: 3600,
    }),

    getMyOrgs: builder.query<MyOrg[], void>({
      query: () => "/factory/my/orgs",
      transformResponse: (res: { items: MyOrg[] } | MyOrg[]) => (Array.isArray(res) ? res : (res?.items ?? [])),
      providesTags: ["FactoryOrgs"],
    }),

    getOrg: builder.query<Org, string>({
      query: (id) => org(id),
      providesTags: (_r, _e, id) => [{ type: "FactoryOrg", id }],
    }),

    /** Поля заявки по ИНН из ЕГРЮЛ/ЕГРИП; ничего не сохраняет */
    lookupInn: builder.mutation<InnRequisites, { inn: string }>({
      query: (body) => ({ url: "/factory/requisites", method: "POST", body }),
    }),

    createOrg: builder.mutation<Org, Partial<OrgRequisites>>({
      query: (body) => ({ url: "/factory/orgs", method: "POST", body }),
      invalidatesTags: ["FactoryOrgs"],
    }),

    updateOrg: builder.mutation<Org, { id: string } & Partial<OrgRequisites>>({
      query: ({ id, ...body }) => ({ url: org(id), method: "PATCH", body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }, "FactoryOrgs"],
    }),

    putBank: builder.mutation<Org, { id: string } & Omit<BankDetails, "masked">>({
      query: ({ id, ...body }) => ({ url: `${org(id)}/bank`, method: "PUT", body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    uploadOrgFile: builder.mutation<OrgFile, { id: string; kind: OrgFileKind; file: File; doc_date?: string }>({
      query: ({ id, kind, file, doc_date }) => {
        const body = new FormData();
        body.append("kind", kind);
        body.append("file", file);
        if (doc_date) body.append("doc_date", doc_date);
        return { url: `${org(id)}/files`, method: "POST", body };
      },
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    deleteOrgFile: builder.mutation<void, { id: string; fileId: string }>({
      query: ({ id, fileId }) => ({ url: `${org(id)}/files/${encodeURIComponent(fileId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    acceptRules: builder.mutation<Org, { id: string; rules_version: string }>({
      query: ({ id, rules_version }) => ({ url: `${org(id)}/accept-rules`, method: "POST", body: { rules_version } }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    submitOrg: builder.mutation<Org, string>({
      query: (id) => ({ url: `${org(id)}/submit`, method: "POST" }),
      invalidatesTags: (_r, _e, id) => [{ type: "FactoryOrg", id }, "FactoryOrgs"],
    }),

    updateMemberRole: builder.mutation<void, { id: string; userId: string; role: OrgRole }>({
      query: ({ id, userId, role }) => ({ url: `${org(id)}/members/${encodeURIComponent(userId)}`, method: "PATCH", body: { role } }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    removeMember: builder.mutation<void, { id: string; userId: string }>({
      query: ({ id, userId }) => ({ url: `${org(id)}/members/${encodeURIComponent(userId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }, "FactoryOrgs"],
    }),

    createInvite: builder.mutation<{ invite: OrgInvite; link: string; token?: string }, { id: string; email: string; role: OrgRole }>({
      query: ({ id, ...body }) => ({ url: `${org(id)}/invites`, method: "POST", body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    revokeInvite: builder.mutation<void, { id: string; inviteId: string }>({
      query: ({ id, inviteId }) => ({ url: `${org(id)}/invites/${encodeURIComponent(inviteId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryOrg", id }],
    }),

    getInvite: builder.query<InviteInfo, string>({
      query: (token) => `/factory/invites/${encodeURIComponent(token)}`,
    }),

    acceptInvite: builder.mutation<{ org_id: string; role: OrgRole }, string>({
      query: (token) => ({ url: "/factory/invites/accept", method: "POST", body: { token } }),
      invalidatesTags: ["FactoryOrgs"],
    }),

    getFactoryCapabilities: builder.query<Capability[], string>({
      query: (id) => `${org(id)}/capabilities`,
      transformResponse: (res: { items: Capability[] } | Capability[]) => (Array.isArray(res) ? res : (res?.items ?? [])),
      providesTags: (_r, _e, id) => [{ type: "FactoryCaps", id }],
    }),

    createCapability: builder.mutation<Capability, { id: string; body: CapabilityInput }>({
      query: ({ id, body }) => ({ url: `${org(id)}/capabilities`, method: "POST", body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryCaps", id }, { type: "FactoryOrg", id }],
    }),

    updateCapability: builder.mutation<Capability, { id: string; capId: string; body: Partial<CapabilityInput> }>({
      query: ({ id, capId, body }) => ({ url: `${org(id)}/capabilities/${encodeURIComponent(capId)}`, method: "PATCH", body }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryCaps", id }, { type: "FactoryOrg", id }],
    }),

    deleteCapability: builder.mutation<void, { id: string; capId: string }>({
      query: ({ id, capId }) => ({ url: `${org(id)}/capabilities/${encodeURIComponent(capId)}`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { id }) => [{ type: "FactoryCaps", id }, { type: "FactoryOrg", id }],
    }),
  }),
});

export const {
  useGetFactoryCatalogQuery,
  useGetMyOrgsQuery,
  useGetOrgQuery,
  useCreateOrgMutation,
  useLookupInnMutation,
  useUpdateOrgMutation,
  usePutBankMutation,
  useUploadOrgFileMutation,
  useDeleteOrgFileMutation,
  useAcceptRulesMutation,
  useSubmitOrgMutation,
  useUpdateMemberRoleMutation,
  useRemoveMemberMutation,
  useCreateInviteMutation,
  useRevokeInviteMutation,
  useGetInviteQuery,
  useAcceptInviteMutation,
  useGetFactoryCapabilitiesQuery,
  useCreateCapabilityMutation,
  useUpdateCapabilityMutation,
  useDeleteCapabilityMutation,
} = factoryApi;

/** Подробности ошибки сервера: код, сообщение, недостающие пункты заявки, путь поля паспорта */
export const errorDetail = (err: unknown): { status?: number | string; code?: string; message?: string; missing?: string[]; path?: string } => {
  const e = err as { status?: number | string; data?: { detail?: unknown } };
  const d = e?.data?.detail;
  if (d && typeof d === "object" && !Array.isArray(d)) {
    const x = d as { code?: string; message?: string; missing?: string[]; field?: string; path?: string };
    return { status: e.status, code: x.code, message: x.message, missing: x.missing, path: x.path ?? x.field };
  }
  // FastAPI 422: detail — список ошибок полей
  if (Array.isArray(d)) return { status: e.status, code: "validation", message: (d[0] as { msg?: string })?.msg };
  return { status: e?.status };
};

/** Ссылка на скачивание файла организации (GET с токеном — через fetch) */
export const orgFilePath = (orgId: string, fileId: string) => `${org(orgId)}/files/${encodeURIComponent(fileId)}`;
