import { useEffect, useRef, useState } from "react";
import { ApiError, apiPath, send } from "./api";
import type { ConversationPreview } from "./types";

/**
 * Миниатюры в списке «Объекты».
 * Картинка идёт через общий api-клиент (Bearer админки), только для строк в зоне видимости,
 * не больше MAX_PARALLEL запросов сразу; при размонтировании строки (смена страницы, поиска) запрос
 * отменяется, а blob освобождается.
 */

export type PreviewState = "loading" | "pending" | "ready" | "none" | "failed" | "unavailable";

export const MAX_PARALLEL = 4;
/** 202 thumbnail_pending: повтор через Retry-After (по умолчанию 2 с, не больше 10 с), всего не больше 5 запросов */
export const MAX_ATTEMPTS = 5;
const DEFAULT_RETRY_S = 2;
const MAX_RETRY_S = 10;
/** 503 thumbnail_unavailable: повтор через Retry-After (обычно 30 с, не больше 60 с) не больше 2 раз, дальше — спокойная заглушка */
export const MAX_UNAVAILABLE_RETRIES = 2;
const UNAVAILABLE_DEFAULT_S = 30;
const UNAVAILABLE_MAX_S = 60;

export const PREVIEW_HINT: Record<PreviewState, string> = {
  loading: "Загружаем превью",
  pending: "Превью готовится — обновите страницу позже",
  ready: "",
  none: "У объекта пока нет модели",
  failed: "Превью недоступно",
  unavailable: "Превью временно недоступно — откройте список позже",
};

/**
 * Контракт GET /v1/admin/conversations/{id}/thumbnail: 200 image/png 192×192; 202 thumbnail_pending + Retry-After;
 * 404 thumbnail_none — модели нет; 422 thumbnail_failed — сборка не удалась (как и прочие ошибки — «недоступно»);
 * 503 thumbnail_unavailable + Retry-After — нехватка памяти или места: заглушка, повтор по Retry-After (не больше 2 раз),
 * дальше спокойная заглушка до следующего открытия списка.
 */

let active = 0;
const waiters: Array<() => void> = [];

function acquire(signal: AbortSignal): Promise<() => void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      active -= 1;
      waiters.shift()?.();
    };
    const start = () => {
      signal.removeEventListener("abort", onAbort);
      if (signal.aborted) {
        // сюда попадаем только из release(): слот свободен — отдаём его следующему
        waiters.shift()?.();
        return reject(new DOMException("aborted", "AbortError"));
      }
      active += 1;
      resolve(release);
    };
    const onAbort = () => {
      const i = waiters.indexOf(start);
      if (i >= 0) waiters.splice(i, 1);
      reject(new DOMException("aborted", "AbortError"));
    };
    if (signal.aborted) return reject(new DOMException("aborted", "AbortError"));
    if (active < MAX_PARALLEL) return start();
    signal.addEventListener("abort", onAbort, { once: true });
    waiters.push(start);
  });
}

type Fetched = { kind: "ready"; blob: Blob } | { kind: "pending"; retryS: number } | { kind: "none" } | { kind: "unavailable"; retryS: number };

function retryAfter(r: Response): number {
  const v = Number(r.headers.get("Retry-After"));
  return Number.isFinite(v) && v > 0 ? Math.min(v, MAX_RETRY_S) : DEFAULT_RETRY_S;
}

async function fetchPreview(url: string, signal: AbortSignal): Promise<Fetched> {
  const release = await acquire(signal);
  try {
    const response = await send(apiPath(url), { signal });
    if (response.status === 202) return { kind: "pending", retryS: retryAfter(response) };
    const blob = await response.blob();
    if (!blob.type.startsWith("image/") || blob.size === 0) throw new Error("not an image");
    return { kind: "ready", blob };
  } catch (e) {
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    if (e instanceof ApiError && e.code === "thumbnail_none") return { kind: "none" };
    if (e instanceof ApiError && e.code === "thumbnail_unavailable") {
      return { kind: "unavailable", retryS: Math.min(e.retryAfter ?? UNAVAILABLE_DEFAULT_S, UNAVAILABLE_MAX_S) };
    }
    throw e;
  } finally {
    release();
  }
}

/** ready/pending с url — грузим; none — «нет модели»; failed — «недоступно» без запроса */
function initialState(p: ConversationPreview | null | undefined): PreviewState {
  const st = p?.status ?? (p?.url ? "ready" : "none");
  if (st === "failed") return "failed";
  if (!p?.url || st === "none") return "none";
  return "loading";
}

/** Состояние миниатюры; `visible` — строка дошла до экрана (загрузка начинается только тогда). */
export function usePreview(p: ConversationPreview | null | undefined, visible: boolean): { state: PreviewState; src: string | null } {
  const url = p?.url ?? null;
  const status = p?.status ?? null;
  const key = `${status}|${url}`;
  // Результат загрузки привязан к ключу: новый url (новая версия) — снова с начального состояния
  const [res, setRes] = useState<{ key: string; state: PreviewState; src: string | null } | null>(null);
  const first = initialState({ status, url });
  const state = res?.key === key ? res.state : first;
  const src = res?.key === key ? res.src : null;

  useEffect(() => {
    if (first !== "loading" || !url || !visible) return;
    const ctl = new AbortController();
    let objectUrl: string | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const put = (st: PreviewState, s: string | null = null) => setRes({ key, state: st, src: s });
    const attempt = async (n: number, busy = 0) => {
      try {
        const r = await fetchPreview(url, ctl.signal);
        if (ctl.signal.aborted) return;
        if (r.kind === "ready") {
          objectUrl = URL.createObjectURL(r.blob);
          put("ready", objectUrl);
        } else if (r.kind === "none") {
          put("none");
        } else if (r.kind === "unavailable") {
          put("unavailable");
          if (busy < MAX_UNAVAILABLE_RETRIES && n + 1 < MAX_ATTEMPTS) timer = setTimeout(() => void attempt(n + 1, busy + 1), r.retryS * 1000);
        } else {
          put("pending");
          if (n + 1 < MAX_ATTEMPTS) timer = setTimeout(() => void attempt(n + 1, busy), r.retryS * 1000);
        }
      } catch {
        if (!ctl.signal.aborted) put("failed");
      }
    };
    void attempt(0);
    return () => {
      ctl.abort();
      if (timer) clearTimeout(timer);
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        setRes(null);
      }
    };
  }, [first, key, url, visible]);

  return { state, src };
}

/** Однократно true, когда элемент попал в зону видимости (с запасом 200px). */
export function useSeen<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(() => typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (seen) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setSeen(true);
        io.disconnect();
      }
    }, { rootMargin: "200px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [seen]);
  return [ref, seen];
}
