import { session } from "./session";

export const API_BASE = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");

export class ApiError extends Error {
  status: number;
  code: string;
  /** Retry-After из ответа, секунды (503/429/202), если сервер его прислал */
  retryAfter: number | null;
  /** detail ответа целиком, если это объект (например, stats у ошибки сборки черновика) */
  detail: Record<string, unknown> | null;
  constructor(status: number, code: string, message: string, retryAfter: number | null = null, detail: Record<string, unknown> | null = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
    this.detail = detail;
  }
}

type Query = Record<string, string | number | undefined | null>;

export function buildPath(path: string, query?: Query) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) {
    if (v !== undefined && v !== null && v !== "") params.set(k, String(v));
  }
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

const FALLBACK: Record<number, string> = {
  400: "Некорректный запрос",
  401: "Требуется вход в панель администратора",
  403: "Нет доступа",
  404: "Не найдено",
  409: "Конфликт: запись уже существует",
  429: "Слишком много попыток. Повторите позже",
};

async function toError(response: Response): Promise<ApiError> {
  let code = `http_${response.status}`;
  let message = FALLBACK[response.status] ?? `Ошибка сервера (${response.status})`;
  let raw: Record<string, unknown> | null = null;
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (detail && typeof detail === "object") {
      raw = detail;
      if (typeof detail.code === "string") code = detail.code;
      if (typeof detail.message === "string" && detail.message) message = detail.message;
    } else if (typeof detail === "string" && detail) {
      message = detail;
    }
  } catch {
    /* тело не JSON */
  }
  const ra = Number(response.headers.get("Retry-After"));
  return new ApiError(response.status, code, message, Number.isFinite(ra) && ra > 0 ? ra : null, raw);
}

export async function send(path: string, init: RequestInit & { auth?: boolean } = {}): Promise<Response> {
  const { auth = true, headers, ...rest } = init;
  const h = new Headers(headers);
  const token = auth ? session.getToken() : null;
  if (token) h.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...rest, headers: h });
  } catch {
    throw new ApiError(0, "network", "Нет связи с сервером");
  }
  if (!response.ok) {
    const error = await toError(response);
    // Истёкшая или отозванная админ-сессия → обратно на экран входа
    if (response.status === 401 && token && session.getToken() === token) {
      session.clear("Сессия истекла. Войдите снова.");
    }
    // Аккаунт администратора заблокирован — сессия больше не действует
    if (response.status === 403 && error.code === "account_blocked" && token && session.getToken() === token) {
      session.clear(error.message);
    }
    throw error;
  }
  return response;
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown; query?: Query; auth?: boolean; headers?: Record<string, string> } = {}): Promise<T> {
  const { method = "GET", body, query, auth, headers } = opts;
  const response = await send(buildPath(path, query), {
    method,
    auth,
    headers: body !== undefined ? { "Content-Type": "application/json", ...headers } : headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Файл с админ-авторизацией (Bearer) — STL/STEP. */
export async function apiBlob(path: string): Promise<{ blob: Blob; filename: string | null }> {
  const response = await send(path);
  const cd = response.headers.get("Content-Disposition") ?? "";
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  return { blob: await response.blob(), filename: m ? decodeURIComponent(m[1]) : null };
}

/** Путь из ответа API (stl_url может прийти как «/v1/admin/...», «/api/admin/...» или «/admin/...»). */
export function apiPath(url: string): string {
  if (/^https?:\/\//.test(url)) {
    try {
      url = new URL(url).pathname + new URL(url).search;
    } catch {
      /* оставляем как есть */
    }
  }
  return url.replace(/^\/(v1|api)(?=\/)/, "");
}

export async function downloadFile(path: string, fallbackName: string) {
  const { blob, filename } = await apiBlob(path);
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename || fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
