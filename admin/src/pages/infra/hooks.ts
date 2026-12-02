import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { fmtBps, fmtBytes, fmtLoad, isRange, type InfraRange, type InfraSeries } from "../../infra";

/** Вкладки §2. Этап 1 рабочие: Сводка, Серверы, Сервисы; остальные заложены. support видит только «Сводку». */
export const TABS: { path: string; label: string; stage: 1 | 2; superOnly?: boolean }[] = [
  { path: "", label: "Сводка", stage: 1 },
  { path: "servers", label: "Серверы", stage: 1 },
  { path: "services", label: "Сервисы", stage: 1 },
  { path: "queues", label: "Очереди", stage: 2 },
  { path: "data", label: "Данные и бэкапы", stage: 2 },
  { path: "security", label: "Безопасность", stage: 2 },
  { path: "deploys", label: "Выкатки", stage: 2 },
  { path: "incidents", label: "Инциденты", stage: 2 },
  { path: "alert-rules", label: "Правила оповещений", stage: 2 },
];

export function useRange(): [InfraRange, (r: InfraRange) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get("range") ?? "";
  const range = isRange(raw) ? raw : "24h";
  const set = (r: InfraRange) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (r === "24h") next.delete("range");
        else next.set("range", r);
        return next;
      },
      { replace: true },
    );
  return [range, set];
}

/** Автообновление раз в 30 с, пока вкладка браузера видна. */
export function useAutoReload(reload: () => void, ms = 30_000) {
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && reload(), ms);
    const onVis = () => document.visibilityState === "visible" && reload();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reload, ms]);
}

/** Счётчик обновлений экрана: раз в 30 с и по кнопке. Графики подписаны на тот же счётчик. */
export function useTick() {
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useAutoReload(reload);
  return [tick, reload] as const;
}

export function seriesFormat(unit: InfraSeries["unit"] | undefined) {
  switch (unit) {
    case "pct":
      return (v: number) => `${Math.round(v)} %`;
    case "bytes":
      return (v: number) => fmtBytes(v);
    case "bps":
      return (v: number) => fmtBps(v);
    case "ms":
      return (v: number) => `${Math.round(v)} мс`;
    default:
      return (v: number) => fmtLoad(v);
  }
}
