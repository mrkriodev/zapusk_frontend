import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import type { CadState } from "../types/apiTypes/CadTypes";

export type StudioFormat = "stl" | "3mf" | "step";

/** Ошибка ручки с кодом из detail.code (например mesh_not_ready, mesh_failed, plan_download_forbidden). */
export class ApiError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, code: string | null) {
    super(`${status} ${code ?? ""}`.trim());
    this.status = status;
    this.code = code;
  }
}

export async function fetchBinary(path: string): Promise<ArrayBuffer> {
  const res = await fetch(API_BASE_URL + path, { headers: await authHeaders() });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: { code?: string } } | null;
    throw new ApiError(res.status, body?.detail?.code ?? null);
  }
  return res.arrayBuffer();
}

export const FORMAT_NAME: Record<StudioFormat, string> = { stl: "STL", "3mf": "3MF", step: "STEP" };

/**
 * Какие форматы есть у версии: по formats (T123) или ссылкам files (T122); старый сервер — только STL.
 * STEP показывается по облегчённой сетке той же версии (B-rep в браузере не читаем, ТЗ §8, этап 1).
 */
export function versionFormats(cad: CadState | undefined): StudioFormat[] {
  if (!cad) return ["stl"];
  const has = (f: string, file?: string | null) => (cad.formats ? cad.formats.includes(f) : Boolean(file));
  const out: StudioFormat[] = [];
  if (has("stl", cad.files?.stl) || !cad.formats) out.push("stl");
  if (has("3mf", cad.files?.three_mf)) out.push("3mf");
  if (cad.formats?.includes("step")) out.push("step"); // признак T123; без formats preview-mesh у STEP не обещан
  return out.length ? out : ["stl"];
}

/** Загруженный пользователем файл: исходник хранится как есть, Студия показывает сетку конвертера приёма (12.9). */
export const isUpload = (cad: CadState | undefined) => cad?.source === "upload";

