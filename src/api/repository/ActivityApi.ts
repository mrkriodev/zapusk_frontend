import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { baseApi } from "../baseApi";
import type { CadVersionsResponse } from "../../types/apiTypes/CadTypes";
import type { MyOrg, Org } from "../../types/apiTypes/FactoryTypes";

// «История активности» собирается из уже существующих ручек; своей ручки истории на сервере нет.
// Здесь — только сборные запросы, которых нет в других репозиториях:
// версии CAD нескольких объектов (GET /conversations/{id}/cad) и заявки фабриканта
// (GET /factory/my/orgs → GET /factory/orgs/{id}: в списке нет дат).

export type ActivityCadVersions = {
  /** Версии по объекту; объекты, для которых запрос упал, сюда не попадают */
  byConversation: Record<string, CadVersionsResponse["items"]>;
  failed: string[];
};

export const activityApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getActivityCadVersions: builder.query<ActivityCadVersions, string[]>({
      async queryFn(ids, _api, _extra, fetchWithBQ) {
        const results = await Promise.all(ids.map((id) => fetchWithBQ(`/conversations/${encodeURIComponent(id)}/cad`)));
        const out: ActivityCadVersions = { byConversation: {}, failed: [] };
        results.forEach((r, i) => {
          if (r.error) out.failed.push(ids[i]);
          else out.byConversation[ids[i]] = (r.data as CadVersionsResponse)?.items ?? [];
        });
        // Все запросы упали — это ошибка источника целиком
        if (ids.length > 0 && out.failed.length === ids.length) return { error: results[0].error as FetchBaseQueryError };
        return { data: out };
      },
      providesTags: (_r, _e, ids) => ids.map((id) => ({ type: "Cad" as const, id })),
    }),

    getActivityFactoryOrgs: builder.query<Org[], void>({
      async queryFn(_arg, _api, _extra, fetchWithBQ) {
        const list = await fetchWithBQ("/factory/my/orgs");
        if (list.error) return { error: list.error };
        const raw = list.data as { items: MyOrg[] } | MyOrg[];
        const mine = Array.isArray(raw) ? raw : (raw?.items ?? []);
        const details = await Promise.all(mine.map((o) => fetchWithBQ(`/factory/orgs/${encodeURIComponent(o.id)}`)));
        const failed = details.find((d) => d.error);
        if (failed) return { error: failed.error as FetchBaseQueryError };
        return { data: details.map((d) => d.data as Org) };
      },
      providesTags: ["FactoryOrgs"],
    }),
  }),
});

export const { useGetActivityCadVersionsQuery, useGetActivityFactoryOrgsQuery } = activityApi;
