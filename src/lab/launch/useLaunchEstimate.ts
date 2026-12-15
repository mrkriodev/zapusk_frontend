import { skipToken } from "@reduxjs/toolkit/query";
import { useGetCapabilitiesQuery } from "../../api/repository/FemApi";
import { useGetLaunchEstimateQuery } from "../../api/repository/LaunchEstimateApi";
import { creditsVisible, quotaBlocksLaunch, supportsLaunchEstimate } from "./launchUi";

/** C4: оценка запуска для текущей ревизии черновика. Запрос уходит, только если сервер умеет C4
 *  (features.credits_estimate_visible есть в /capabilities) и черновик есть; при смене ревизии — новый запрос.
 *  404 (не автор, старый сервер) и 409 (ревизия устарела) — оценки нет, интерфейс прежний. */
export function useLaunchEstimate(conversationId: string | null | undefined, draftRevision: number | null | undefined) {
  const caps = useGetCapabilitiesQuery();
  const features = caps.data?.features;
  const enabled = supportsLaunchEstimate(features) && Boolean(conversationId) && draftRevision != null;
  const query = useGetLaunchEstimateQuery(enabled ? { conversationId: conversationId as string, draftRevision } : skipToken,
    { refetchOnMountOrArgChange: 30 });
  const estimate = enabled && !query.isError && query.data?.draft_revision === draftRevision ? query.data : undefined;
  return {
    estimate,
    showCredits: creditsVisible(features, estimate),
    blocked: quotaBlocksLaunch(estimate?.quota),
    loading: enabled && query.isFetching && !estimate,
  };
}

export type LaunchEstimateState = ReturnType<typeof useLaunchEstimate>;
