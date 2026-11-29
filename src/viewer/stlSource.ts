import { API_BASE_URL } from "../api/baseApi";
import { tokenStorage } from "../store/tokenStore";

// Загрузка STL модели объекта для просмотра на платформе.
// Используется та же ручка, что и для «Скачать STL»: GET /conversations/{id}/cad/{version}/download?format=stl
// Последние файлы держим в памяти, чтобы миниатюра и окно просмотра не качали одно и то же дважды.
const MAX_CACHED = 6;
const cache = new Map<string, Promise<ArrayBuffer>>();

export const stlKey = (conversationId: string, version: number) => `${conversationId}:${version}`;

export function fetchStl(conversationId: string, version: number): Promise<ArrayBuffer> {
  const key = stlKey(conversationId, version);
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const request = (async () => {
    const token = await tokenStorage.getToken();
    const url = `${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}/cad/${version}/download?format=stl`;
    const response = await fetch(url, { headers: { "X-User-Id": token } });
    if (!response.ok) throw new Error(`STL ${response.status}`);
    return response.arrayBuffer();
  })();
  request.catch(() => cache.delete(key));
  cache.set(key, request);
  while (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string);
  return request;
}
