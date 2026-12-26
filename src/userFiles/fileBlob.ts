import { useEffect, useState } from "react";
import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import { onAccountChange } from "../auth/authStore";
import { UploadError } from "../api/repository/UserFilesApi";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";

// Скачивание и просмотр файлов проекта (zapusk docs/contracts/project_files.md, §4). Авторизация — Bearer,
// поэтому fetch → Blob → objectURL: токен не попадает в <a href> и <img src>, ссылок с токеном в адресе нет.
// Адрес собираем из id: download_url и view_url в ответе говорят только, что ручка есть.

type Mode = "download" | "view" | "thumbnail";

async function fetchBlob(id: string, mode: Mode): Promise<Blob> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/user-files/${encodeURIComponent(id)}/${mode}`, { headers: await authHeaders() });
  } catch {
    throw new UploadError(0, "network", "");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: { code?: string; message?: string } | string } | null;
    const detail = body?.detail;
    throw new UploadError(res.status, typeof detail === "object" && detail?.code ? detail.code : `http_${res.status}`, typeof detail === "object" && typeof detail?.message === "string" ? detail.message : "");
  }
  return res.blob();
}

export const canDownload = (file: UserFile) => Boolean(file.download_url);
export const canView = (file: UserFile) => Boolean(file.view_url);

/** Скачать оригинал под его именем: временная ссылка на Blob, сразу освобождается */
export async function downloadUserFile(file: UserFile): Promise<void> {
  const blob = await fetchBlob(file.id, "download");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Миниатюры и просмотр одной картинки делят один Blob; держим не больше MAX картинок, старые освобождаем
const MAX = 40;
const cache = new Map<string, Promise<string>>();
const VIEW_TYPES = ["image/jpeg", "image/png"];

/** Выход из аккаунта или вход под другим: картинки прежнего пользователя освобождаем */
export function clearImageCache() {
  cache.forEach((url) => void url.then((u) => URL.revokeObjectURL(u), () => undefined));
  cache.clear();
}
onAccountChange(() => clearImageCache());

function viewUrl(id: string, mode: "view" | "thumbnail", version = ""): Promise<string> {
  const key = `${mode}:${id}:${version}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  // Для просмотра — только JPG и PNG: иной ответ (HTML, SVG) не превращаем в картинку, показываем «Не удалось показать»
  const next = fetchBlob(id, mode).then((blob) => {
    if (!VIEW_TYPES.includes(blob.type.split(";")[0].trim().toLowerCase())) throw new UploadError(0, "view_bad_type", "");
    return URL.createObjectURL(blob);
  });
  next.catch(() => cache.delete(key));
  cache.set(key, next);
  while (cache.size > MAX) {
    const [oldId, old] = cache.entries().next().value as [string, Promise<string>];
    cache.delete(oldId);
    void old.then((url) => URL.revokeObjectURL(url), () => undefined);
  }
  return next;
}

/** Картинка файла как objectURL (или ошибка); null — пока грузится или просмотра нет */
export function useImageUrl(file: UserFile | null): { url: string | null; failed: boolean } {
  return useBlobUrl(file && canView(file) ? file.id : null, "view");
}

/** Картинка, сохранённая в самом файле КОМПАС. После перечитывания (read_at) запрашивается заново */
export function useThumbnailUrl(file: Pick<UserFile, "id" | "has_thumbnail" | "read_at">): { url: string | null; failed: boolean } {
  return useBlobUrl(file.has_thumbnail ? file.id : null, "thumbnail", file.read_at ?? "");
}

function useBlobUrl(id: string | null, mode: "view" | "thumbnail", version = ""): { url: string | null; failed: boolean } {
  const key = id && `${id}:${version}`;
  const [state, setState] = useState<{ key: string | null; url: string | null; failed: boolean }>({ key: null, url: null, failed: false });
  useEffect(() => {
    if (!id) return;
    let alive = true;
    viewUrl(id, mode, version).then(
      (url) => alive && setState({ key, url, failed: false }),
      () => alive && setState({ key, url: null, failed: true }),
    );
    return () => { alive = false; };
  }, [id, key, mode, version]);
  return state.key === key ? { url: state.url, failed: state.failed } : { url: null, failed: false };
}
