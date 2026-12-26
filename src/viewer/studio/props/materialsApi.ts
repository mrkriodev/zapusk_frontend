import { baseApi } from "../../../api/baseApi";

// Справочник материалов с плотностями (бэкенд, GET /materials; контракт drafts/studio/backend-contract.md)
export type MaterialSource = { ref: string; label: string; url: string };
export type Material = {
  code: string;
  alloy: string;
  name: string;
  condition: string;
  density_kg_m3: number;
  density_g_cm3: number;
  density_note: string;
  sources: MaterialSource[];
  default_for_alloy: boolean;
};
export type MaterialsResponse = {
  version: string;
  lang: string;
  reference_temperature_c: number;
  dataset: string;
  items: Material[];
};

/** Предел ожидания справочника: без него зависший запрос держит «Загружаем справочник…» бесконечно */
export const MATERIALS_TIMEOUT_MS = 15000;

// Эндпоинт подключается вместе с ленивым чанком «Свойств» и в основной чанк не попадает
const materialsApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    getMaterials: build.query<MaterialsResponse, string>({
      query: (lang) => ({ url: "/materials", params: { lang }, timeout: MATERIALS_TIMEOUT_MS }),
      keepUnusedDataFor: 3600,
    }),
  }),
  overrideExisting: false,
});

export const { useGetMaterialsQuery } = materialsApi;
