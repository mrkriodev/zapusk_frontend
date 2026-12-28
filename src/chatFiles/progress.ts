import { t } from "../i18n/i18n";
import type { ReadProgress } from "../types/apiTypes/UserFilesTypes";
import { errorText as fileErrorText, formatSize } from "../userFiles/texts";
import { MAX_FILE_BYTES } from "../userFiles/formats";

// T184: статус сообщения-вложения «Загружается → Проверка → Читается ≈N% → Прочитан / Ошибка».
// Процент чтения — оценка сервера по размеру и формату (не по страницам), поэтому подпись «≈N%».
// Дольше оценки — держим 95 % и «Ещё читаю…»; назад процент не идёт: на клиенте помним наибольший.

export type AttachPhase =
  | { kind: "uploading"; percent: number }
  | { kind: "checking" }
  | { kind: "reading"; percent: number; overdue: boolean }
  | { kind: "ready"; partial: boolean }
  | { kind: "error"; code: string };

/** Наибольший процент, который мы уже показали по файлу: оценка сервера может колебаться */
const seen = new Map<string, number>();

/** Процент чтения для показа: не больше 95 до конца, не меньше показанного ранее; overdue — ровно 95 */
export function readingPercent(fileId: string, progress: Pick<ReadProgress, "percent" | "overdue">): number {
  const raw = progress.overdue ? 95 : Math.min(95, Math.max(0, Math.round(progress.percent)));
  const value = Math.max(raw, seen.get(fileId) ?? 0);
  seen.set(fileId, value);
  return value;
}

/** Фаза по прогрессу сервера (GET /conversations/{id}/attachments, GET /user-files/{id}) */
export function phaseOf(fileId: string, progress: ReadProgress | null | undefined, errorCode?: string | null): AttachPhase {
  const stage = progress?.stage ?? "queued";
  if (stage === "error") return { kind: "error", code: errorCode || "reader_failed" };
  if (stage === "ready" || stage === "partial") {
    seen.delete(fileId);
    return { kind: "ready", partial: stage === "partial" };
  }
  if (stage === "queued") return { kind: "checking" };
  return { kind: "reading", percent: readingPercent(fileId, progress ?? { percent: 0, overdue: false }), overdue: Boolean(progress?.overdue) };
}

export const isActive = (phase: AttachPhase) => phase.kind === "uploading" || phase.kind === "checking" || phase.kind === "reading";

/** Подпись статуса */
export function phaseLabel(phase: AttachPhase): string {
  switch (phase.kind) {
    case "uploading": return t("Загружается {p}%", { p: phase.percent });
    case "checking": return t("Проверка");
    case "reading": return phase.overdue ? t("Ещё читаю…") : t("Читается ≈{p}%", { p: phase.percent });
    case "ready": return phase.partial ? t("Прочитан частично") : t("Прочитан");
    case "error": return t("Ошибка");
  }
}

/** Ширина полосы прогресса, % */
export function phaseBar(phase: AttachPhase): number {
  if (phase.kind === "uploading") return phase.percent;
  if (phase.kind === "reading") return phase.percent;
  if (phase.kind === "ready") return 100;
  return 0;
}

/** Понятный текст ошибки загрузки и чтения в чате; limit — лимит файла с сервера */
export function attachErrorText(code: string, limit?: number | null, message?: string | null): string {
  switch (code) {
    case "file_too_large":
    case "too_big":
      return t("Файл больше {size}. Сожмите его или разделите на части", { size: formatSize(limit ?? MAX_FILE_BYTES) });
    case "empty":
    case "empty_file":
      return t("Файл пустой — в нём нет данных. Проверьте, что сохранили его до конца");
    case "unsupported":
    case "invalid_extension":
      return t("Этот формат пока не читается. Подойдут PDF, DOCX, XLSX, CSV, STEP, STL, 3MF, OBJ");
    case "signature_mismatch": return t("Содержимое файла не совпадает с расширением. Сохраните файл заново в нужном формате и приложите ещё раз");
    case "macro_not_allowed": return t("В файле есть макросы — такие файлы не принимаются. Сохраните его без макросов (например, XLSX вместо XLSM)");
    case "encrypted": return t("Файл защищён паролем. Снимите защиту и приложите ещё раз");
    case "iges_unsupported": return t("Сжатый или двоичный IGES не читается. Сохраните IGES в текстовом виде или пришлите STEP");
    case "quota_exceeded": return t("Место для файлов закончилось. Удалите ненужные файлы в разделе «Мои файлы»");
    case "project_not_found": return t("Проект для файла не найден — обновите страницу и приложите файл ещё раз");
    case "feature_disabled":
    case "http_404":
      return t("Сервер пока не принимает файлы в чате");
    case "forbidden":
    case "http_403":
      return t("Нет прав прикладывать файлы сюда");
    case "http_415": return t("Этот формат пока не читается. Подойдут PDF, DOCX, XLSX, CSV, STEP, STL, 3MF, OBJ");
    case "http_400":
    case "http_422":
      return message ? t("Сервер не принял файл: {reason}", { reason: message }) : t("Сервер не принял файл. Проверьте, что он открывается, и приложите ещё раз");
    case "closed": return t("Это закрытый формат САПР. Сохраните модель в STEP, а чертёж — в PDF, и приложите их");
    case "zip_limit":
    case "unzip_limit":
      return t("Внутри файла слишком большой архив — его нельзя безопасно прочитать");
    case "conversation_not_found": return t("Диалог не найден — откройте его заново и приложите файл ещё раз");
    case "auth_required":
    case "http_401":
      return t("Войдите, чтобы прикладывать файлы");
    case "aborted": return t("Загрузка отменена");
    case "network": return t("Связь прервалась во время загрузки. Проверьте подключение и попробуйте ещё раз");
    case "http_413": return t("Файл больше {size}. Сожмите его или разделите на части", { size: formatSize(limit ?? MAX_FILE_BYTES) });
    case "http_429":
    case "rate_limited":
      return t("Слишком много загрузок подряд. Попробуйте через минуту");
    default:
      if (/^http_5\d\d$/.test(code)) return t("Сервер не принял файл. Попробуйте ещё раз чуть позже");
      // Неизвестный код от сервера — его сообщение, иначе общий понятный текст (не «Ошибка: код»)
      if (/^http_\d+$/.test(code)) return message ? t("Сервер не принял файл: {reason}", { reason: message }) : t("Не удалось загрузить файл. Попробуйте ещё раз");
      return fileErrorText(code, message || t("Сервер не принял файл. Проверьте, что он открывается, и приложите ещё раз"));
  }
}
