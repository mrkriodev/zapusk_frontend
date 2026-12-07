import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { useGetCapabilitiesQuery } from "../api/repository/FemApi";
import { t } from "../i18n/i18n";
import { USER_FILES_ENABLED } from "./formats";

/** Кнопка «Удалить проект» — только если сервер умеет DELETE /projects/{id} (zapusk #174, features.project_delete).
 *  Старый сервер поля не отдаёт — кнопки нет; пока /capabilities не ответил — тоже нет. */
export function useProjectDeleteSupported(): boolean {
  const caps = useGetCapabilitiesQuery(undefined, { skip: !USER_FILES_ENABLED });
  return USER_FILES_ENABLED && caps.data?.features?.project_delete === true;
}

export type ProjectDeleteError = { status?: unknown; code?: string; files?: number };

export function projectDeleteError(e: unknown): ProjectDeleteError {
  const err = e as FetchBaseQueryError;
  const detail = (err?.data as { detail?: { code?: string; files?: number } } | undefined)?.detail;
  return { status: err?.status, code: typeof detail === "object" ? detail?.code : undefined, files: typeof detail === "object" ? detail?.files : undefined };
}

/** Понятный текст ошибки удаления проекта; 409 project_not_empty сюда не приходит — для него окно подтверждения */
export function projectDeleteErrorText({ status, code }: ProjectDeleteError): string {
  if (code === "project_busy") return t("Файлы проекта ещё читаются или индексируются. Попробуйте удалить проект через несколько секунд.");
  if (status === 503 || code === "delete_failed") return t("Сервер не смог удалить фрагменты файлов из поиска. Проект не удалён, попробуйте позже.");
  if (status === 403) return t("Удалить проект может только его владелец.");
  if (status === "FETCH_ERROR" || status === "TIMEOUT_ERROR") return t("Нет связи с сервером. Проверьте подключение и попробуйте ещё раз");
  return t("Не удалось удалить проект. Попробуйте ещё раз.");
}
