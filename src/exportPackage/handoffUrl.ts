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

const isHandoffPart = (part: string) => part.startsWith(`${PARAM}=`);

/** Значение handoff=… из фрагмента; null — параметра нет (пустое значение — "") */
function fragmentToken(url: string): string | null {
  const i = url.indexOf("#");
  if (i < 0) return null;
  const part = url.slice(i + 1).split("&").find(isHandoffPart);
  if (part === undefined) return null;
  const raw = part.slice(PARAM.length + 1);
  try { return decodeURIComponent(raw); } catch { return raw; }
}

/** Адрес без handoff=… во фрагменте. Остальные части фрагмента остаются как были, без перекодирования
 *  (#x&handoff=t → #x, #a=1&handoff=t&b → #a=1&b). Подходит для полного адреса, пути и самого hash */
export function stripHandoff(url: string): string {
  const i = url.indexOf("#");
  if (i < 0) return url;
  const parts = url.slice(i + 1).split("&");
  if (!parts.some(isHandoffPart)) return url;
  const rest = parts.filter((part) => !isHandoffPart(part)).join("&");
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
    // Токен принимается только на адресе Фабрики; с любой другой страницы он просто удаляется из адреса
    if (u.pathname.replace(/\/+$/, "") !== "/factory") return stripHandoff(url);
    const id = u.searchParams.get("object");
    const version = Number(u.searchParams.get("version"));
    const value = id && Number.isInteger(version) ? stored(id, version) : null;
    if (id && value && token && value.token === token) rememberHandoff(id, version, { ...value, accepted: true });
  } catch {
    /* адрес не разобрать — токен просто отбрасывается */
  }
  return stripHandoff(url);
}

/** Документ открыт по адресу с #handoff=… (на любой странице): убрать токен из адреса до старта Метрики и первого hit.
 *  Принимается он только на /factory (acceptHandoffUrl). Смена фрагмента без перезагрузки — то же самое */
function captureNow() {
  if (fragmentToken(location.href) === null) return;
  history.replaceState(history.state, "", acceptHandoffUrl(location.href));
}

export function captureHandoffFromLocation() {
  if (typeof window === "undefined") return;
  captureNow();
  // Смена только фрагмента в том же документе (ссылка или адрес с #handoff= на открытой странице) — без перезагрузки
  window.addEventListener("hashchange", captureNow);
}

/** Передача, принятая на этой вкладке (адрес Фабрики пришёл с тем же токеном) */
export function readHandoff(conversationId: string, version: number): StoredHandoff | null {
  const value = stored(conversationId, version);
  return value?.accepted ? value : null;
}
