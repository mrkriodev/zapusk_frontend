import { baseApi } from "../baseApi";
import type { Lang } from "../../i18n/i18n";
import type {
  CatalogCard, CatalogQuery, CatalogResponse, CreatePurchaseArgs, LicenseTerms, ListingDraft, PurchaseRequest,
} from "../../types/apiTypes/ModelplaceTypes";

// Каталог Моделплейса (контракт T45 §3). Каталог и карточка открыты без входа;
// с входом сервер добавляет свои флаги (can_request, my_request, is_own).
const clean = (q: CatalogQuery) => {
  const out: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === "" || v === false) continue;
    out[k] = v === true ? 1 : (v as string | number);
  }
  return out;
};

export const modelplaceApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getCatalog: builder.query<CatalogResponse, CatalogQuery>({
      query: (q) => ({ url: "/modelplace/listings", params: clean(q) }),
      providesTags: ["Modelplace"],
    }),
    getCatalogCard: builder.query<CatalogCard, { id: string; lang: Lang }>({
      query: ({ id, lang }) => ({ url: `/modelplace/listings/${encodeURIComponent(id)}`, params: { lang } }),
      providesTags: (_r, _e, a) => [{ type: "Modelplace", id: a.id }],
    }),
    getLicenseTemplates: builder.query<LicenseTerms[], Lang>({
      query: (lang) => ({ url: "/modelplace/licenses", params: { lang } }),
      transformResponse: (res: LicenseTerms[] | { items: LicenseTerms[] }) => (Array.isArray(res) ? res : (res?.items ?? [])),
    }),
    createPurchaseRequest: builder.mutation<PurchaseRequest, CreatePurchaseArgs>({
      query: ({ id, ...body }) => ({ url: `/modelplace/listings/${encodeURIComponent(id)}/purchase-requests`, method: "POST", body }),
      invalidatesTags: (_r, _e, a) => [{ type: "Modelplace", id: a.id }, "PurchaseRequests"],
    }),
    getMyPurchaseRequests: builder.query<PurchaseRequest[], Lang>({
      query: (lang) => ({ url: "/modelplace/purchase-requests", params: { lang } }),
      transformResponse: (res: PurchaseRequest[] | { items: PurchaseRequest[] }) => (Array.isArray(res) ? res : (res?.items ?? [])),
      providesTags: ["PurchaseRequests"],
    }),
    cancelPurchaseRequest: builder.mutation<PurchaseRequest, string>({
      query: (id) => ({ url: `/modelplace/purchase-requests/${encodeURIComponent(id)}/cancel`, method: "POST" }),
      invalidatesTags: ["PurchaseRequests", "Modelplace"],
    }),
    /** Предзаполнение окна «Разместить»: категория и характеристики из параметров версии модели */
    getListingDraft: builder.query<ListingDraft, { conversation_id: string; version: number; lang: Lang }>({
      query: (params) => ({ url: "/listings/draft", params }),
    }),
  }),
});

export const {
  useGetCatalogQuery,
  useGetCatalogCardQuery,
  useGetLicenseTemplatesQuery,
  useCreatePurchaseRequestMutation,
  useGetMyPurchaseRequestsQuery,
  useGetListingDraftQuery,
  useCancelPurchaseRequestMutation,
} = modelplaceApi;
