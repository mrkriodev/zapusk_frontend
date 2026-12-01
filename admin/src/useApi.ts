import { useCallback, useEffect, useState } from "react";
import { ApiError, api } from "./api";

type Result<T> = { key: string; data?: T; error?: ApiError };

/**
 * GET-запрос с перезагрузкой. Пока ответ для текущего ключа не пришёл — loading.
 * Старые данные остаются на экране до прихода новых (без мигания таблиц).
 */
export function useApi<T>(path: string | null, deps: unknown[] = []) {
  const [tick, setTick] = useState(0);
  const key = path === null ? "" : `${path}#${tick}#${JSON.stringify(deps)}`;
  const [result, setResult] = useState<Result<T>>({ key: "" });
  const [last, setLast] = useState<{ data: T; at: number } | undefined>(undefined);

  useEffect(() => {
    if (path === null) return;
    let alive = true;
    api<T>(path)
      .then((data) => {
        if (!alive) return;
        setResult({ key, data });
        setLast({ data, at: Date.now() });
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setResult({ key, error: e instanceof ApiError ? e : new ApiError(0, "unknown", String(e)) });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  const current = result.key === key;
  return {
    data: current ? (result.data ?? last?.data) : last?.data,
    updatedAt: last?.at ?? null,
    error: current ? result.error : undefined,
    loading: path !== null && !current,
    reload,
  };
}
