import { useSyncExternalStore } from "react";

/** true, пока выполняется медиазапрос (например, «(min-width: 768px)»): рендерим одну разметку вместо двух скрытых */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
    () => true,
  );
}
