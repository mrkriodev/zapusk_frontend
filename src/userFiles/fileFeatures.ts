import { useGetCapabilitiesQuery } from "../api/repository/FemApi";
import type { UserFileList } from "../types/apiTypes/UserFilesTypes";
import { USER_FILES_ENABLED } from "./formats";

export type FileFeatures = { taskFiles: boolean; download: boolean; storedFormats: boolean };

/** Файлы задач, скачивание и вложения без чтения (project_files.md, §0): GET /capabilities → features или тот же блок
 *  в списке файлов проекта. Старый сервер полей не отдаёт — всё false, интерфейс прежний. */
export function useFileFeatures(list?: UserFileList | null): FileFeatures {
  const caps = useGetCapabilitiesQuery(undefined, { skip: !USER_FILES_ENABLED });
  const f = caps.data?.features;
  const l = list?.features;
  return {
    taskFiles: USER_FILES_ENABLED && (f?.project_task_files === true || l?.task_files === true),
    download: USER_FILES_ENABLED && (f?.file_download === true || l?.download === true),
    storedFormats: USER_FILES_ENABLED && (f?.stored_formats === true || l?.stored_formats === true),
  };
}
