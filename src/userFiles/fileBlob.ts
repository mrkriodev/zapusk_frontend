import { useEffect, useState } from "react";
import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import { onAccountChange } from "../auth/authStore";
import { UploadError } from "../api/repository/UserFilesApi";
import { isTiff } from "./formats";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";

// Скачивание и просмотр файлов проекта (zapusk docs/contracts/project_files.md, §4). Авторизация — Bearer,
// поэтому fetch → Blob → objectURL: токен не попадает в <a href> и <img src>, ссылок с токеном в адресе нет.
// Адрес собираем из id: download_url и view_url в ответе говорят только, что ручка есть.

type ImageMode = "view" | "thumbnail" | `sheets/${number}`;
type Mode = "download" | ImageMode;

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
/** TIFF браузер не показывает: сервер отвечает 409, смотреть — миниатюрой и листами */
export const canView = (file: UserFile) => Boolean(file.view_url) && !isTiff(file.ext.toLowerCase());

/** Лист, построенный сервером: PDF, DXF, DWG, КОМПАС, сканы. Поля has_sheet у прежнего сервера нет — тогда пробуем
 *  форматы, у которых лист бывает, и при отказе показываем картинку из файла */
const TRY_SHEET = new Set([".cdw", ".frw", ".tif", ".tiff"]);
export const hasSheet = (file: UserFile) => file.has_sheet ?? (Boolean(file.has_thumbnail) && TRY_SHEET.has(file.ext.toLowerCase()));

/** Есть что показать картинкой: сам файл (JPG, PNG), лист или картинка, сохранённая в файле САПР */
export const canPreview = (file: UserFile) => canView(file) || Boolean(file.has_thumbnail) || Boolean(file.has_sheet);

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

// Миниатюры и просмотр одной картинки делят один Blob. Держим не больше MAX картинок, старые освобождаем;
// картинку, которая сейчас на экране (users > 0), не отзываем, даже если их больше MAX
const MAX = 40;
type Entry = { url: Promise<string>; users: number };
const cache = new Map<string, Entry>();
const VIEW_TYPES = ["image/jpeg", "image/png"];

const revoke = (entry: Entry) => void entry.url.then((url) => URL.revokeObjectURL(url), () => undefined);

/** Выход из аккаунта или вход под другим: картинки прежнего пользователя освобождаем */
export function clearImageCache() {
  cache.forEach(revoke);
  cache.clear();
}
onAccountChange(() => clearImageCache());

function trim() {
  for (const [key, entry] of cache) {
    if (cache.size <= MAX) return;
    if (entry.users > 0) continue;
    cache.delete(key);
    revoke(entry);
  }
}

/** Взять картинку; вызвавший обязан вернуть её через release, когда перестал показывать */
function acquire(id: string, mode: ImageMode, version: string): Entry {
  const key = `${mode}:${id}:${version}`;
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    hit.users += 1;
    return hit;
  }
  // Для просмотра — только JPG и PNG: иной ответ (HTML, SVG) не превращаем в картинку, показываем «Не удалось показать».
  // Лист строит сам сервер, у КОМПАС это SVG; показываем его только через <img>, где скрипты не выполняются
  const types = mode.startsWith("sheets/") ? [...VIEW_TYPES, "image/svg+xml"] : VIEW_TYPES;
  const url = fetchBlob(id, mode).then((blob) => {
    if (!types.includes(blob.type.split(";")[0].trim().toLowerCase())) throw new UploadError(0, "view_bad_type", "");
    return URL.createObjectURL(blob);
  });
  const entry: Entry = { url, users: 1 };
  url.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
  cache.set(key, entry);
  trim();
  return entry;
}

function release(entry: Entry) {
  entry.users -= 1;
  trim();
}

/** Плашка в списке: маленькая картинка сервера, если она есть, — оригинал фото ради 48 px не тянем; у PDF, DXF и DWG — лист */
export function useSmallImage(file: UserFile, active: boolean): { url: string | null; failed: boolean } {
  const mode: ImageMode = file.has_thumbnail ? "thumbnail" : canView(file) ? "view" : "sheets/1";
  return useBlobUrl(active && canPreview(file) ? file.id : null, mode, mode === "view" ? "" : file.read_at ?? "");
}

/** Просмотр: сам файл → лист → картинка из файла. source — что показано: от него зависит пояснение под картинкой */
export function usePreviewImage(file: UserFile): { url: string | null; failed: boolean; source: "file" | "sheet" | "embedded" } {
  const view = canView(file);
  const wantSheet = !view && hasSheet(file);
  const original = useBlobUrl(view ? file.id : null, "view");
  const sheet = useBlobUrl(wantSheet ? file.id : null, "sheets/1", file.read_at ?? "");
  const small = useBlobUrl(!view && file.has_thumbnail && (!wantSheet || sheet.failed) ? file.id : null, "thumbnail", file.read_at ?? "");
  if (view) return { ...original, source: "file" };
  if (wantSheet && !(sheet.failed && file.has_thumbnail)) return { ...sheet, source: "sheet" };
  return { ...small, source: "embedded" };
}

/** Картинка, сохранённая в самом файле САПР. После перечитывания (read_at) запрашивается заново */
export function useThumbnailUrl(file: Pick<UserFile, "id" | "has_thumbnail" | "read_at">, active = true): { url: string | null; failed: boolean } {
  return useBlobUrl(active && file.has_thumbnail ? file.id : null, "thumbnail", file.read_at ?? "");
}

/** Лист файла (страница скана) — один Blob на все вырезки с него */
export function useSheetUrl(file: Pick<UserFile, "id" | "read_at">, sheet: number | null): { url: string | null; failed: boolean } {
  return useBlobUrl(sheet ? file.id : null, `sheets/${sheet ?? 1}`, file.read_at ?? "");
}

type BlobState = { key: string | null; url: string | null; failed: boolean };
const EMPTY: BlobState = { key: null, url: null, failed: false };

function useBlobUrl(id: string | null, mode: ImageMode, version = ""): { url: string | null; failed: boolean } {
  const key = id && `${id}:${version}`;
  const [state, setState] = useState(EMPTY);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    const entry = acquire(id, mode, version);
    entry.url.then(
      (url) => alive && setState({ key, url, failed: false }),
      () => alive && setState({ key, url: null, failed: true }),
    );
    return () => {
      alive = false;
      setState(EMPTY);  // адрес после release может быть отозван — повторно его не показываем
      release(entry);
    };
  }, [id, key, mode, version]);
  return state.key === key ? { url: state.url, failed: state.failed } : EMPTY;
}

/** Строка рядом с экраном? Миниатюры списка грузим только для таких; ref ставится на саму плашку */
export function useNearScreen(): [(node: Element | null) => void, boolean] {
  const [node, setNode] = useState<Element | null>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!node) return;
    const observer = new IntersectionObserver((entries) => setNear(entries[entries.length - 1].isIntersecting), { rootMargin: "300px" });
    observer.observe(node);
    return () => observer.disconnect();
  }, [node]);
  return [setNode, near];
}
