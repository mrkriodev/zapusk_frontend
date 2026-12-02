import { API_BASE_URL } from "../../api/baseApi";
import { getAuthToken } from "../../auth/authStore";
import { tokenStorage } from "../../store/tokenStore";
import { getLocale } from "../../i18n/i18n";
import { orgFilePath } from "../../api/repository/FactoryApi";
import type { OrgFile } from "../../types/apiTypes/FactoryTypes";

/** «1 декабря 2026» — без «г.», чтобы не было двойной точки в конце фразы */
export const fmtDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" }).replace(/\s?г\.$/, "") : "—";
export const fmtDateTime = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString(getLocale(), { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) : "—";
export const todayIso = () => new Date().toISOString().slice(0, 10);

/** Выписка ЕГРЮЛ старше 30 дней по дате документа */
export const isStaleExtract = (f: OrgFile) => f.kind === "egrul_extract" && !!f.doc_date && Date.now() - new Date(f.doc_date).getTime() > 30 * 864e5;

/** Скачивание файла по API: GET с токеном, сохраняем как blob */
export async function downloadPath(path: string, name: string) {
  const headers: Record<string, string> = { "X-User-Id": await tokenStorage.getToken() };
  const token = getAuthToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE_URL}${path}`, { headers });
  if (!res.ok) throw new Error(String(res.status));
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Скачивание файла организации */
export const downloadOrgFile = (orgId: string, file: OrgFile) => downloadPath(orgFilePath(orgId, file.id), file.name);
