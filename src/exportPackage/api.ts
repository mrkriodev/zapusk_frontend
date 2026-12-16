import { baseApi } from "../api/baseApi";

// C6 / T93 (zapusk #253, docs/contracts/c6_export_package.md): пакет с паспортом и передача на Фабрику

export type ExportFormat = "step" | "3mf" | "stl";
export const EXPORT_FORMATS: ExportFormat[] = ["step", "3mf", "stl"];

export type ExportHint = {
  export_class_hint: "lrd" | "controlled" | null;
  export_review_required: boolean;
  reasons: string[];
  message: string | null;
};

export type FactoryHandoff = {
  object: { conversation_id: string; version: number; title: string | null; product_class?: string | null; research_mode: "class" | "research" };
  research: { mode: string; confirmed: boolean; confirmed_at: string | null; reason: string | null };
  export: ExportHint;
  package: { manifest: Record<string, unknown>; manifest_sha256: string; href: string };
  handoff_token: string;
  expires_at: string;
  factory_url: string;
};

export type HandoffArgs = { conversationId: string; version: number; confirmResearch?: boolean; lang: string; formats?: ExportFormat[] };
export type PackageArgs = { conversationId: string; version: number; lang: string; formats?: ExportFormat[] };

export const exportPackageApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    downloadExportPackage: builder.query<{ blob: Blob; fileName?: string }, PackageArgs>({
      query: ({ conversationId, version, lang, formats = EXPORT_FORMATS }) => ({
        url: `/conversations/${conversationId}/cad/${version}/export-package`,
        params: { formats: formats.join(","), lang },
        responseHandler: async (response) => {
          // ошибки (403/404/409) — JSON с detail, как у остальных ручек
          if (!response.ok) return response.json().catch(() => null);
          const disposition = response.headers.get("content-disposition");
          const match = disposition?.match(/filename\*?=(?:UTF-8''|")?([^;"]+)/i);
          return { blob: await response.blob(), fileName: match?.[1] ? decodeURIComponent(match[1]) : undefined };
        },
      }),
      keepUnusedDataFor: 0,
    }),
    factoryHandoff: builder.mutation<FactoryHandoff, HandoffArgs>({
      query: ({ conversationId, version, confirmResearch = false, lang, formats = EXPORT_FORMATS }) => ({
        url: `/conversations/${conversationId}/cad/${version}/factory-handoff`,
        method: "POST",
        body: { confirm_research: confirmResearch, lang, formats },
      }),
    }),
  }),
});

export const { useLazyDownloadExportPackageQuery, useFactoryHandoffMutation } = exportPackageApi;
