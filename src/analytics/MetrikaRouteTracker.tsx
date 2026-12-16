import { useEffect, useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { stripHandoff } from "../exportPackage/handoffUrl";
import { hitPage, leavePrivateLinkWithMetrika } from "./metrika";

/** Служебные параметры Лаборатории: их подставляет сама страница (адрес объекта, T189), это не новый просмотр */
const SERVICE_PARAMS = ["conversation", "version"];

/** Адрес без служебных параметров: смена только conversation/version не шлёт hit */
function pageKey(pathname: string, search: string, hash: string): string {
  const params = new URLSearchParams(search);
  for (const key of SERVICE_PARAMS) params.delete(key);
  const rest = params.toString();
  // C6: снятие #handoff=… с адреса — не новый просмотр
  return `${pathname}${rest ? `?${rest}` : ""}${stripHandoff(hash)}`;
}

/** Отправляет просмотр в Метрику при каждой смене адреса внутри SPA. Монтируется внутри BrowserRouter. */
export default function MetrikaRouteTracker() {
  const { pathname, search, hash } = useLocation();
  const key = pageKey(pathname, search, hash);
  // P5: на /p/{token} с уже загруженным счётчиком — перезагрузка до отрисовки кадра (tag.js и Вебвизор выгружаются)
  useLayoutEffect(() => { leavePrivateLinkWithMetrika(pathname); }, [pathname]);
  // Зависимость — ключ без conversation/version: navigate(replace) на /?conversation=<id> не даёт лишнего hit
  useEffect(() => {
    // После useEffect в PageMeta заголовок уже новый
    const id = window.setTimeout(() => hitPage(location.href), 0);
    return () => window.clearTimeout(id);
  }, [key]);
  return null;
}
