/** C6: токен передачи на Фабрику приходит во фрагменте factory_url — /factory?object=…&version=…#handoff=<токен> (zapusk #253).
 *  Фрагмент не уходит на сервер и в его логи, но адрес целиком видят Метрика (init, hit, Вебвизор) и всё, что берёт
 *  location.href (контекст идеи). Поэтому токен забирается из адреса раньше них: при загрузке документа — в main.tsx
 *  до startMetrika(), при переходе внутри SPA — до navigate() (Profile). Дальше он живёт только в sessionStorage.
 *  Модуль без зависимостей: подключается в main.tsx и metrika.ts. */
import type { ExportHint } from "./api";

const PARAM = "handoff";

/** Пометка экспортного контроля из ответа handoff — для блока «Объект для заказа» на Фабрике (переживает перезагрузку вкладки).
 *  accepted — адрес Фабрики пришёл с тем же токеном, что вернул сервер этой вкладке */
export type StoredHandoff = { export: ExportHint; token: string; accepted?: boolean };

const key = (conversationId: string, version: number) => `zapusk.handoff.${conversationId}.${version}`;

function fragmentToken(url: string): string | null {
  const i = url.indexOf("#");
  if (i < 0) return null;
  const fragment = url.slice(i + 1);
  return new RegExp(`(^|&)${PARAM}=`).test(fragment) ? new URLSearchParams(fragment).get(PARAM) : null;
}

/** Адрес без handoff=… во фрагменте; остальной фрагмент сохраняется. Подходит для полного адреса, пути и самого hash */
export function stripHandoff(url: string): string {
  const i = url.indexOf("#");
  if (i < 0) return url;
  const fragment = url.slice(i + 1);
  if (!new RegExp(`(^|&)${PARAM}=`).test(fragment)) return url;
  const params = new URLSearchParams(fragment);
  params.delete(PARAM);
  const rest = params.toString();
  return url.slice(0, i) + (rest ? `#${rest}` : "");
}

export function rememberHandoff(conversationId: string, version: number, value: StoredHandoff) {
  try { sessionStorage.setItem(key(conversationId, version), JSON.stringify(value)); } catch { /* приватный режим */ }
}

function stored(conversationId: string, version: number): StoredHandoff | null {
  try {
    const raw = sessionStorage.getItem(key(conversationId, version));
    return raw ? JSON.parse(raw) as StoredHandoff : null;
  } catch {
    return null;
  }
}

/** Сверяет токен из фрагмента с ответом сервера этой вкладке (object/version — из query) и возвращает адрес без токена */
export function acceptHandoffUrl(url: string): string {
  const token = fragmentToken(url);
  if (token === null) return url;
  try {
    const u = new URL(url, "http://local");
    const id = u.searchParams.get("object");
    const version = Number(u.searchParams.get("version"));
    const value = id && Number.isInteger(version) ? stored(id, version) : null;
    if (id && value && token && value.token === token) rememberHandoff(id, version, { ...value, accepted: true });
  } catch {
    /* адрес не разобрать — токен просто отбрасывается */
  }
  return stripHandoff(url);
}

/** Документ открыт по адресу с #handoff=…: сверить токен и убрать его из адреса до старта Метрики и первого hit */
export function captureHandoffFromLocation() {
  if (typeof window === "undefined" || fragmentToken(location.href) === null) return;
  history.replaceState(history.state, "", acceptHandoffUrl(location.href));
}

/** Передача, принятая на этой вкладке (адрес Фабрики пришёл с тем же токеном) */
export function readHandoff(conversationId: string, version: number): StoredHandoff | null {
  const value = stored(conversationId, version);
  return value?.accepted ? value : null;
}
