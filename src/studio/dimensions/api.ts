import { API_BASE_URL } from "../../api/baseApi";
import { authHeaders } from "../../api/authHeaders";
import { getLang } from "../../i18n/i18n";

/** Размер техпаспорта 12.9 (T126, бэк #51): GET/PATCH /conversations/{id}/cad/{v}/passport/dimensions */
export type DimensionKind = "linear" | "diameter" | "radius" | "angle";
export type DimensionStatus = "extracted" | "confirmed" | "corrected";
export type Vec3 = [number, number, number];

export type Dimension = {
  id: string;
  name: string;
  kind: DimensionKind;
  unit: "mm" | "deg";
  nominal_mm: number;
  tol_plus_mm: number | null;
  tol_minus_mm: number | null;
  /** Точки размера в координатах CAD (мм, Z — ось двигателя); только для диаметров секций с известной z */
  anchor: { a: Vec3; b: Vec3 } | null;
  status: DimensionStatus;
  source: string | null;
  method: string;
  corrected_value: number | null;
  updated_by: { user_id: string; name: string | null; anonymous: boolean } | null;
  updated_at: string | null;
  stale: boolean;
};

export type DimensionList = { version: number; source: string | null; items: Dimension[] };

export type DimensionAction =
  | { action: "confirm"; tol_plus?: number | null; tol_minus?: number | null }
  | { action: "correct"; value: number; tol_plus?: number | null; tol_minus?: number | null }
  | { action: "reset" };

export class DimensionsError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, code: string | null) {
    super(`${status} ${code ?? ""}`.trim());
    this.status = status;
    this.code = code;
  }
}

const base = (conversationId: string, version: number) =>
  `${API_BASE_URL}/conversations/${encodeURIComponent(conversationId)}/cad/${version}/passport/dimensions`;

/** T151-12: без ответа сервера панель не крутит спиннер бесконечно — ошибка «timeout» и «Повторить» */
export const DIMENSIONS_TIMEOUT_MS = 30_000;

/**
 * timeoutMs > 0 — тайм-аут на весь запрос, включая чтение тела ответа (res.json()).
 * timeoutMs = 0 — без тайм-аута: для PATCH, чтобы не показывать ошибку по запросу, который мог примениться.
 */
async function request<T>(url: string, init?: RequestInit, timeoutMs = DIMENSIONS_TIMEOUT_MS): Promise<T> {
  const headers: Record<string, string> = { ...(await authHeaders()) };
  if (init?.body) headers["Content-Type"] = "application/json";
  const ctrl = new AbortController();
  const timer = timeoutMs > 0 ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    let res: Response;
    try {
      res = await fetch(url, { ...init, headers, signal: ctrl.signal });
    } catch {
      throw new DimensionsError(0, ctrl.signal.aborted ? "timeout" : "network");
    }
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { detail?: { code?: string } } | null;
      if (ctrl.signal.aborted) throw new DimensionsError(0, "timeout");
      throw new DimensionsError(res.status, body?.detail?.code ?? null);
    }
    try {
      return (await res.json()) as T;
    } catch {
      throw new DimensionsError(0, ctrl.signal.aborted ? "timeout" : "network");
    }
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export const fetchDimensions = (conversationId: string, version: number, timeoutMs?: number) =>
  request<DimensionList>(`${base(conversationId, version)}?lang=${getLang()}`, undefined, timeoutMs);

export const patchDimension = (conversationId: string, version: number, id: string, body: DimensionAction) =>
  request<Dimension>(`${base(conversationId, version)}/${encodeURIComponent(id)}?lang=${getLang()}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  }, 0);

/** Действующее значение: исправленное пользователем или извлечённое */
export const dimensionValue = (d: Dimension) => (d.status === "corrected" && d.corrected_value != null ? d.corrected_value : d.nominal_mm);

/** Число из поля ввода (запятая или точка); пустое — null, неверное — NaN */
export function parseNumber(text: string): number | null {
  const s = text.trim().replace(",", ".");
  if (s === "") return null;
  return /^[-+]?\d*\.?\d+$/.test(s) ? Number(s) : NaN;
}
