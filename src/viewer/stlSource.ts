import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import { createBodySink, expectedLength } from "./bodySink";
import { isMeshOnly, previewMeshPath, studioMeshPath } from "../studio/access";

// Загрузка STL модели объекта для просмотра на платформе.
// Используется та же ручка, что и для «Скачать STL»: GET /conversations/{id}/cad/{version}/download?format=stl
// На FREE при включённом ограничении (T118) вместо исходника берётся облегчённая сетка …/preview-mesh.
// Последние файлы держим в памяти, чтобы миниатюра и окно просмотра не качали одно и то же дважды.
const MAX_CACHED = 6;
const cache = new Map<string, Promise<ArrayBuffer>>();

/**
 * Предел по отсутствию хода: загрузка прерывается, только если N секунд нет ни ответа, ни новых байтов.
 * Медленная, но идущая загрузка большого STL не прерывается, сколько бы ни шла.
 */
export const STALL_MS = 20000;

/** GET с пределом по отсутствию хода; тело читается целиком. Зависшая загрузка отменяется (AbortController) */
async function fetchBody(url: string, init: RequestInit, onResponse?: (r: Response, signal: AbortSignal) => Promise<Response | null>): Promise<ArrayBuffer> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const touch = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error("stalled")), STALL_MS);
  };
  try {
    touch();
    let response = await fetch(url, { ...init, signal: controller.signal });
    if (onResponse) {
      const next = await onResponse(response, controller.signal);
      if (next) response = next;
      touch();
    }
    if (!response.ok) throw new Error(`STL ${response.status}`);
    const reader = response.body?.getReader();
    if (!reader) return await response.arrayBuffer();
    // Куски пишутся сразу в общий буфер: в памяти одна копия тела, как у arrayBuffer() (bodySink.ts)
    const sink = createBodySink(expectedLength(response.headers));
    for (;;) {
      touch();
      const { done, value } = await reader.read();
      if (done) break;
      sink.write(value);
    }
    return sink.finish();
  } catch (e) {
    throw controller.signal.aborted ? new Error("STL stalled") : e;
  } finally {
    clearTimeout(timer);
  }
}

export const stlKey = (conversationId: string, version: number) => `${conversationId}:${version}`;

/**
 * T175: сетка для миниатюры там, где /cad не загружен («Мои объекты», публикация, Фабрика): сначала облегчённая сетка,
 * исходный STL — только если её нет (старый сервер). Полный STL версии из PicoGK (до ~0,5 ГБ) ради картинки не качаем.
 */
export async function fetchThumbMesh(conversationId: string, version: number): Promise<ArrayBuffer> {
  let missing = false;
  try {
    return await fetchBody(API_BASE_URL + previewMeshPath(conversationId, version), { headers: await authHeaders() }, async (response) => {
      // Полный STL — только если облегчённой сетки у версии нет (404 mesh_not_found); 409/5xx/сеть — без миниатюры
      if (response.status === 404 && !isMeshOnly(conversationId, version)) missing = true;
      if (!response.ok) throw new Error(`mesh ${response.status}`);
      return null;
    });
  } catch (e) {
    if (!missing) throw e;
  }
  return fetchStl(conversationId, version);
}

export function fetchStl(conversationId: string, version: number): Promise<ArrayBuffer> {
  const path = studioMeshPath(conversationId, version) ?? `/conversations/${encodeURIComponent(conversationId)}/cad/${version}/download?format=stl`;
  const key = path;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const request = (async () => {
    const headers = await authHeaders();
    // Гость на FREE при включённом ограничении сервера: исходник закрыт (403) — показываем облегчённую сетку
    return fetchBody(API_BASE_URL + path, { headers }, async (response, signal) =>
      response.status === 403 ? fetch(API_BASE_URL + previewMeshPath(conversationId, version), { headers, signal }) : null);
  })();
  request.catch(() => cache.delete(key));
  cache.set(key, request);
  while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string);
  return request;
}
