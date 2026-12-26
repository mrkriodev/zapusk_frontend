import { useState, useSyncExternalStore } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { useGetDesignSeriesQuery, type SeriesArgs } from "./designSeriesApi";

export const SERIES_POLL_MS = 3000;
/** Предел опроса на случай «вечного» running: дольше — без опроса, с кнопкой «Проверить ещё раз» */
export const SERIES_POLL_LIMIT_MS = 30 * 60 * 1000;

const onVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
const visible = () => document.visibilityState !== "hidden";

export const isBuilding = (status: string | undefined) => status === "queued" || status === "running";

/**
 * Состояние серии с опросом раз в 3 с, пока она строится (queued/running).
 * Опрос стоит, пока вкладка скрыта; итог (в том числе failed), ошибка запроса или предел времени — без опроса.
 */
export function useSeriesPoll(args: SeriesArgs | undefined) {
  const shown = useSyncExternalStore(onVisibility, visible, () => true);
  const [since, setSince] = useState(() => Date.now());
  const q = useGetDesignSeriesQuery(args ?? skipToken);
  const building = isBuilding(q.data?.status);
  // время ответа сервера — из данных запроса, а не из часов при отрисовке
  const stale = building && (q.fulfilledTimeStamp ?? since) - since > SERIES_POLL_LIMIT_MS;
  const poll = Boolean(args) && building && shown && !stale && !q.isError;
  useGetDesignSeriesQuery(poll && args ? args : skipToken, { pollingInterval: SERIES_POLL_MS });
  const retry = () => { setSince(Date.now()); void q.refetch(); };
  return { ...q, building, stale, retry };
}
