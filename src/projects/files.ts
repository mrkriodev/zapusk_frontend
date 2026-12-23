import { t } from "../i18n/i18n";
import type { UserFile } from "../types/apiTypes/UserFilesTypes";
import { errorText } from "./roles";

/** Последствия удаления файла проекта: уходит у всех участников и из всех задач, где прикреплён (project_files.md, §3) */
export function deleteText(file: UserFile, fromTask = false): string {
  // у вложения без чтения нет ни фрагментов, ни значений
  const base = file.stored_only
    ? t("Файл «{name}» будет удалён из проекта безвозвратно, у всех участников.", { name: file.name })
    : t("Файл «{name}» будет удалён из проекта безвозвратно, у всех участников. Удалятся и фрагменты из поиска, и подтверждённые значения.", { name: file.name });
  // в карточке задачи список задач файла не приходит — говорим общими словами
  if (!file.tasks?.length) return fromTask ? `${base} ${t("Он пропадёт и из этой задачи, и из всех других, где прикреплён.")}` : base;
  return `${base} ${t("Он пропадёт и из задач: {list}.", { list: file.tasks.map((task) => `#${task.number}`).join(", ") })}`;
}

// Отказы по файлам задач (project_files.md, §9); остальные коды — общие тексты проекта. Здесь, а не в roles.ts:
// roles.ts попадает в основной чанк, а эти тексты нужны только карточке задачи.
const TASK_FILE_ERRORS: Record<string, string> = {
  task_files_limit: "В задаче уже 50 файлов — это предел.",
  task_file_not_found: "Этого файла уже нет в задаче.",
  task_deleted: "Задачу удалили, пока файл загружался.",
  task_files_disabled: "Файлы в задачах на сервере пока не включены.",
  file_not_found: "Файл уже удалён или недоступен.",
  project_archived: "Проект в архиве: менять файлы и задачи нельзя.",
  forbidden: "Для этого действия вашей роли не хватает прав.",
};

/** Отказ загрузки в задачу: 403 — дело в праве править задачу, а не в праве загружать в проект; остальное — общий текст */
export function taskUploadError(err: { code: string }): string | null {
  return err.code === "forbidden" ? t("Загружать файлы в эту задачу может тот, кто может её править.") : null;
}

export function taskFileError(e: unknown): string {
  const code = (e as { data?: { detail?: { code?: string } } } | null)?.data?.detail?.code;
  const known = code ? TASK_FILE_ERRORS[code] : undefined;
  return known ? t(known) : errorText(e);
}
