import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { hitPage } from "./metrika";

/** Отправляет просмотр в Метрику при каждой смене адреса внутри SPA. Монтируется внутри BrowserRouter. */
export default function MetrikaRouteTracker() {
  const { pathname, search, hash } = useLocation();
  useEffect(() => {
    // После useEffect в PageMeta заголовок уже новый
    const id = window.setTimeout(() => hitPage(location.href), 0);
    return () => window.clearTimeout(id);
  }, [pathname, search, hash]);
  return null;
}
