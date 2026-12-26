import { fetchStl, fetchThumbMesh, stlKey } from "./stlSource";

// Миниатюры моделей для карточек объектов. Строятся в браузере из STL и кэшируются в IndexedDB
// по объекту, версии модели и теме, чтобы не качать STL при каждом открытии профиля.
const DB = "zapusk-thumbs";
const STORE = "thumbs";
const memory = new Map<string, string>();
const pending = new Map<string, Promise<string>>();

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
let dbPromise: Promise<IDBDatabase | null> | null = null;
const db = () => (dbPromise ??= openDb());

async function idbGet(key: string): Promise<Blob | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve) => {
    const req = d.transaction(STORE).objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result as Blob | undefined);
    req.onerror = () => resolve(undefined);
  });
}
async function idbPut(key: string, blob: Blob) {
  const d = await db();
  if (!d) return;
  d.transaction(STORE, "readwrite").objectStore(STORE).put(blob, key);
}

// Не больше двух миниатюр строятся одновременно
let active = 0;
const queue: (() => void)[] = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((r) => queue.push(r));
  active++;
  try {
    return await job();
  } finally {
    active--;
    queue.shift()?.();
  }
}

// Зависшая загрузка или отрисовка не держит очередь: через минуту место освобождается, карточка — с заглушкой
const THUMB_TIMEOUT_MS = 60000;
function withTimeout<T>(job: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("thumbnail timeout")), ms); });
  return Promise.race([job, limit]).finally(() => clearTimeout(timer));
}

export const THUMB_W = 480;
export const THUMB_H = 300;

export function getThumbnail(conversationId: string, version: number, mesh = false): Promise<string> {
  const theme = document.documentElement.dataset.theme === "dark" ? "d" : "l";
  const key = `${stlKey(conversationId, version)}:${theme}:v1`;
  const ready = memory.get(key);
  if (ready) return Promise.resolve(ready);
  const running = pending.get(key);
  if (running) return running;
  const job = (async () => {
    let blob = await idbGet(key);
    if (!blob) {
      blob = await slot(() => withTimeout((async () => {
        const data = await (mesh ? fetchThumbMesh : fetchStl)(conversationId, version);
        const { renderThumbnail } = await import("./stlScene");
        return renderThumbnail(data, THUMB_W, THUMB_H);
      })(), THUMB_TIMEOUT_MS));
      void idbPut(key, blob);
    }
    const url = URL.createObjectURL(blob);
    memory.set(key, url);
    return url;
  })();
  pending.set(key, job);
  job.finally(() => pending.delete(key)).catch(() => undefined);
  return job;
}
