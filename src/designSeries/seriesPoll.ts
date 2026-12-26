import { useState, useSyncExternalStore } from "react";
import { skipToken } from "@reduxjs/toolkit/query";
import { seriesFails, seriesPath, useGetDesignSeriesQuery, type SeriesArgs } from "./designSeriesApi";

export const SERIES_POLL_MS = 3000;
/** Пауза после неудачных запросов растёт вдвое (6, 12, 24 с), но не дольше 30 с */
export const SERIES_POLL_MAX_MS = 30_000;
/** Столько неудач подряд — и опрос останавливается до «Проверить ещё раз» */
export const SERIES_POLL_FAILS = 4;
/** Предел опроса на случай «вечного» running: дольше — без опроса, с кнопкой «Проверить ещё раз» */
export const SERIES_POLL_LIMIT_MS = 30 * 60 * 1000;

const onVisibility = (cb: () => void) => {
  document.addEventListener("visibilitychange", cb);
  return () => document.removeEventListener("visibilitychange", cb);
};
const visible = () => document.visibilityState !== "hidden";

export const isBuilding = (status: string | undefined) => status === "queued" || status === "running";

export function errorStatus(error: unknown): number | null {
  const status = (error as { status?: unknown } | undefined)?.status;
  return typeof status === "number" ? status : null;
}

/**
 * Состояние серии с опросом раз в 3 с, пока она строится (queued/running).
 * Опрос стоит, пока вкладка скрыта, и после итога (в том числе failed). Временная ошибка (сеть, 5xx) опрос не
 * останавливает — пауза растёт; 4xx, SERIES_POLL_FAILS неудач подряд или предел времени — без опроса (interrupted/stale).
 */
export function useSeriesPoll(args: SeriesArgs | undefined) {
  const shown = useSyncExternalStore(onVisibility, visible, () => true);
  const key = args ? seriesPath(args) : "";
  const fails = useSyncExternalStore(seriesFails.subscribe, () => seriesFails.get(key), () => 0);
  const [since, setSince] = useState(() => Date.now());
  const q = useGetDesignSeriesQuery(args ?? skipToken);
  const building = isBuilding(q.data?.status);
  // время ответа сервера — из данных запроса, а не из часов при отрисовке
  const stale = building && (q.fulfilledTimeStamp ?? since) - since > SERIES_POLL_LIMIT_MS;
  const code = q.isError ? errorStatus(q.error) : null;
  const interrupted = building && (fails >= SERIES_POLL_FAILS || (code !== null && code >= 400 && code < 500));
  const poll = Boolean(args) && building && shown && !stale && !interrupted;
  const pollingInterval = Math.min(SERIES_POLL_MS * 2 ** fails, SERIES_POLL_MAX_MS);
  useGetDesignSeriesQuery(poll && args ? args : skipToken, { pollingInterval });
  const retry = () => { setSince(Date.now()); seriesFails.reset(key); void q.refetch(); };
  return { ...q, building, stale, interrupted, retry };
}
