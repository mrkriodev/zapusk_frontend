import { getLocale, t } from "../i18n/i18n";
import type { UserFileStatus } from "../types/apiTypes/UserFilesTypes";

/** Ниже этой уверенности значение подтверждается вручную (CONFIDENCE_CONFIRM в api/user_files_doc.py) */
export const CONFIDENCE_CONFIRM = 0.8;

export const STATUS_LABEL: Record<UserFileStatus, string> = {
  queued: "В очереди",
  reading: "Читается…",
  ready: "Прочитан",
  partial: "Прочитан частично",
  error: "Ошибка чтения",
};

/** Коды ошибок API (detail.code) и читателей (errors[].code) → понятный текст */
const ERRORS: Record<string, string> = {
  file_too_large: "Файл больше 100 МБ",
  quota_exceeded: "В проекте закончилось место для файлов",
  invalid_extension: "Этот формат не читается",
  signature_mismatch: "Содержимое файла не совпадает с его расширением",
  macro_not_allowed: "Файлы с макросами не принимаются",
  feature_disabled: "Загрузка файлов пока выключена на сервере",
  forbidden: "Нет прав на загрузку в этот проект",
  not_ready: "Файл ещё читается",
  file_busy: "Файл ещё читается, попробуйте удалить через несколько секунд",
  network: "Нет связи с сервером. Проверьте подключение и попробуйте ещё раз",
  reader_not_available: "Для этого формата пока нет читателя",
  reader_failed: "Читатель не смог разобрать файл",
  timeout: "Чтение заняло слишком много времени",
  memory: "Файлу не хватило памяти при чтении",
  unzip_limit: "Архив внутри файла слишком большой",
  macro: "В файле найдены макросы",
  read_in_progress: "Файл уже читается — дождитесь окончания",
  file_missing: "Исходный файл не найден в хранилище — загрузите его заново",
  rate_limited: "Слишком много перечитываний за час. Попробуйте позже",
};

export function errorText(code: string | null | undefined, message?: string | null): string {
  if (!code) return message || t("Не удалось прочитать файл");
  const known = ERRORS[code];
  if (known) return t(known);
  return message || t("Ошибка: {code}", { code });
}

export function formatSize(bytes: number): string {
  const locale = getLocale();
  if (bytes < 1024) return t("{n} Б", { n: bytes });
  if (bytes < 1024 * 1024) return t("{n} КБ", { n: (bytes / 1024).toLocaleString(locale, { maximumFractionDigits: 0 }) });
  if (bytes < 1024 * 1024 * 1024) return t("{n} МБ", { n: (bytes / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 }) });
  return t("{n} ГБ", { n: (bytes / 1024 / 1024 / 1024).toLocaleString(locale, { maximumFractionDigits: 1 }) });
}

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString(getLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function formatNumber(value: number): string {
  return value.toLocaleString(getLocale(), { maximumFractionDigits: 6 });
}

export const percent = (confidence: number) => `${Math.round(confidence * 100)} %`;
