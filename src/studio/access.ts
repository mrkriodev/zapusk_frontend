import { getAuthUser, useAuth, type AccountUser } from "../auth/authStore";

// T118. Тариф в Студии (решение 41): на FREE только просмотр по облегчённой сетке, скачивания нет.
// Ограничение за флагом и по умолчанию выключено. Сервер присылает в GET /users/me plan и
// studio.{lightweight_only, can_download, enforce} (enforce = STUDIO_FREE_ENFORCE) — тогда решает он.
// Без studio (гость, старый сервер) — флаг сборки VITE_STUDIO_FREE_LIMIT=1 и тариф FREE; без флага всё как раньше,
// а если сервер всё же ответит 403 на исходник, окно 3D возьмёт облегчённую сетку (stlSource).
export type StudioAccess = { lightweight: boolean; canDownload: boolean };

const FULL: StudioAccess = { lightweight: false, canDownload: true };

export function studioAccess(user: AccountUser | null): StudioAccess {
  const s = user?.studio;
  if (s && (s.lightweight_only != null || s.can_download != null)) {
    const lightweight = !!s.lightweight_only;
    return { lightweight, canDownload: s.can_download ?? !lightweight };
  }
  if (import.meta.env.VITE_STUDIO_FREE_LIMIT !== "1") return FULL;
  const free = (user?.plan || "FREE").toUpperCase() === "FREE";
  return free ? { lightweight: true, canDownload: false } : FULL;
}

export const useStudioAccess = () => studioAccess(useAuth().user);

/** Облегчённая сетка версии: бинарный STL до 20 000 треугольников (backend-contract.md, T118). */
export const previewMeshPath = (conversationId: string, version: number) =>
  `/conversations/${encodeURIComponent(conversationId)}/cad/${version}/preview-mesh?part=main`;

/** T175: версии из PicoGK — полный STL до ~0,5 ГБ, смотрим только облегчённую сетку */
const meshOnly = new Set<string>();
export const markMeshOnly = (conversationId: string, version: number) => meshOnly.add(`${conversationId}:${version}`);
export const isMeshOnly = (conversationId: string, version: number) => meshOnly.has(`${conversationId}:${version}`);

/** Путь облегчённой сетки, если её нужно брать вместо исходника; иначе null. */
export const studioMeshPath = (conversationId: string, version: number) =>
  studioAccess(getAuthUser()).lightweight || meshOnly.has(`${conversationId}:${version}`) ? previewMeshPath(conversationId, version) : null;
