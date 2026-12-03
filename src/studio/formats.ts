import { API_BASE_URL } from "../api/baseApi";
import { authHeaders } from "../api/authHeaders";
import type { CadState } from "../types/apiTypes/CadTypes";

export type StudioFormat = "stl" | "3mf";

export async function fetchBinary(path: string): Promise<ArrayBuffer> {
  const res = await fetch(API_BASE_URL + path, { headers: await authHeaders() });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  return res.arrayBuffer();
}

export const FORMAT_NAME: Record<StudioFormat, string> = { stl: "STL", "3mf": "3MF" };

/** Какие форматы есть у версии: по formats (T123) или ссылкам files (T122); старый сервер — только STL. */
export function versionFormats(cad: CadState | undefined): StudioFormat[] {
  if (!cad) return ["stl"];
  const has3mf = cad.formats ? cad.formats.includes("3mf") : Boolean(cad.files?.three_mf);
  return has3mf ? ["stl", "3mf"] : ["stl"];
}

