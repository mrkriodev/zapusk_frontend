import { useEffect, type RefObject } from "react";
import { useLocation } from "react-router-dom";

/**
 * Прокрутка к якорю заголовка (#раздел) внутри области прокрутки страницы: роутер сам этого не делает.
 * Без якоря при смене статьи область прокручивается к началу.
 */
export function useHashScroll(container: RefObject<HTMLElement | null>, key: string) {
  const { hash } = useLocation();
  useEffect(() => {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    const target = id ? document.getElementById(id) : null;
    if (target) target.scrollIntoView({ block: "start" });
    else container.current?.scrollTo({ top: 0 });
  }, [hash, key, container]);
}
