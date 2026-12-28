import { t } from "../i18n/i18n";
import { errorText } from "./texts";

// Коды файлов задач и вложений без чтения (project_files.md, §5 и §9). Отдельно от texts.ts: тот модуль в основном
// чанке (чат), а эти тексты нужны только вкладке «Файлы» проекта и карточке задачи — они грузятся отдельными чанками.
const MORE: Record<string, string> = {
  task_not_found: "Задача не найдена: её могли удалить",
  task_deleted: "Задачу удалили, пока файл загружался — файл не сохранён",
  task_files_limit: "В задаче уже 50 файлов — это предел",
  task_files_disabled: "Файлы в задачах на сервере пока не включены",
  prepare_timeout: "Сервер не успел проверить файл. Попробуйте ещё раз",
  memory_limit: "Файл слишком сложный для проверки",
  prepare_failed: "Сервер не смог проверить файл",
  files_busy: "Сервер занят проверкой других файлов. Попробуйте через минуту",
  stored_only: "Файл хранится без чтения: читать в нём нечего",
  view_not_supported: "Посмотреть можно только картинки JPG и PNG",
  duplicate_file: "Такой файл уже есть в проекте",
  file_in_use: "Файл прикреплён другими участниками",
};

export function fileErrorText(code: string | null | undefined, message?: string | null): string {
  const known = code ? MORE[code] : undefined;
  return known ? t(known) : errorText(code, message);
}
