import { API_BASE_URL, baseApi } from "../baseApi";
import type { OpenSourceComponent, OpenSourceData } from "../../constants/openSource";

// GET /open-source — компоненты открытого ПО и лицензии (публичная, backend PR #134).
// GET /open-source/notices — THIRD_PARTY_NOTICES, text/plain: открываем ссылкой.

const validComponent = (c: unknown): c is OpenSourceComponent => {
  const x = c as Partial<OpenSourceComponent> | null;
  return !!x && typeof x.name === "string" && !!x.name.trim() && typeof x.license === "string" && !!x.license.trim();
};

/** Данные ответа или null, если в нём нет ни одного компонента (тогда страница берёт запасной список) */
export const parseOpenSource = (data: unknown): OpenSourceData | null => {
  const d = data as Partial<OpenSourceData> | null;
  const components = Array.isArray(d?.components) ? d.components.filter(validComponent) : [];
  if (!d || !components.length) return null;
  return { ...d, components };
};

export const OPEN_SOURCE_NOTICES_URL = `${API_BASE_URL}/open-source/notices`;

export const openSourceApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getOpenSource: builder.query<unknown, void>({
      query: () => "/open-source",
    }),
  }),
});

export const { useGetOpenSourceQuery } = openSourceApi;
