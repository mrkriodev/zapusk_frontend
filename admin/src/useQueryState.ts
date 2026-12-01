import { useCallback } from "react";
import { useLocation, useSearchParams } from "react-router-dom";

/** Фильтры списка в адресной строке — сохраняются при возврате из карточки. */
export function useQueryState<K extends string>(keys: readonly K[]) {
  const [params, setParams] = useSearchParams();
  const { pathname } = useLocation();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ""])) as Record<K, string>;
  const set = useCallback(
    (patch: Partial<Record<K, string>>) => {
      // Отложенный поиск мог сработать уже после перехода в карточку —
      // тогда не возвращаем пользователя на список.
      if (window.location.pathname !== pathname) return;
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(patch) as [string, string | undefined][]) {
            if (v) next.set(k, v);
            else next.delete(k);
          }
          // смена фильтра — на первую страницу
          if (!("offset" in patch)) next.delete("offset");
          return next;
        },
        { replace: true },
      );
    },
    [setParams, pathname],
  );
  return [values, set] as const;
}
