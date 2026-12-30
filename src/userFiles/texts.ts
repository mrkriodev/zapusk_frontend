import { getLang, getLocale, t } from "../i18n/i18n";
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
  file_too_large: "Файл больше допустимого размера",
  quota_exceeded: "В проекте закончилось место для файлов",
  invalid_extension: "Этот формат не читается",
  signature_mismatch: "Содержимое файла не совпадает с его расширением",
  iges_unsupported: "Сжатый или двоичный IGES не читается. Сохраните IGES в текстовом виде или пришлите STEP",
  header_invalid: "Заголовок Parasolid повреждён или обрывается. Сохраните файл заново или пришлите STEP",
  xml_dtd_not_allowed: "Файл VTU с объявлением DTD не принимается. Сохраните его заново без DTD",
  macro_not_allowed: "Файлы с макросами не принимаются",
  feature_disabled: "Загрузка файлов пока выключена на сервере",
  forbidden: "Нет прав на загрузку в этот проект",
  not_ready: "Файл ещё читается",
  file_busy: "Файл ещё читается, попробуйте удалить через несколько секунд",
  delete_forbidden: "Удалить файл может владелец проекта или тот, кто его загрузил",
  project_deleted: "Проект удалён во время загрузки — загрузите файл ещё раз",
  project_not_found: "Проект не найден или у вас нет к нему доступа",
  project_archived: "Проект в архиве: файлы можно только открыть",
  file_not_found: "Файл уже удалён или недоступен",
  image_too_large: "Картинка слишком большая по числу пикселей",
  image_unreadable: "Картинка повреждена или не читается",
  tiff_unsupported: "Такой вид TIFF не читается. Сохраните файл в PNG или PDF",
  tiff_pages_too_many: "В TIFF слишком много страниц. Разделите файл на части",
  invalid_text: "Текстовый файл должен быть в кодировке UTF-8 или Windows-1251",
  network: "Нет связи с сервером. Проверьте подключение и попробуйте ещё раз",
  reader_not_available: "Для этого формата пока нет читателя",
  reader_failed: "Читатель не смог разобрать файл",
  timeout: "Чтение заняло слишком много времени",
  memory: "Файлу не хватило памяти при чтении",
  unzip_limit: "Архив внутри файла слишком большой",
  macro: "В файле найдены макросы",
  geometry_not_read: "Свойства прочитаны, геометрия не читается; для 3D-просмотра и расчётов нужен STEP",
  drawing_values_not_read: "Лист чертежа показан, но размеры и надписи с него не извлекаются. Для чисел пришлите PDF или DXF",
  composition_not_read: "Состав сборки из файла не читается",
  geometry_restored: "3D-геометрия восстановлена из файла САПР и проверена. Сверьте размеры; для расчётов надёжнее STEP из самой САПР",
  mesh_only: "Приближённая сетка, для расчётов нужен STEP",
  // to-lab (zapusk #100)
  transfer_unconfirmed: "Сервер не подтвердил перенос. Откройте диалог — значения могли перенестись",
  nothing_confirmed: "Нет подтверждённых значений: отметьте значения из файла, затем перенесите",
  nothing_applied: "Ни одно подтверждённое значение не подошло полям Лаборатории",
  read_in_progress: "Файл уже читается — дождитесь окончания",
  file_missing: "Исходный файл не найден в хранилище — загрузите его заново",
  rate_limited: "Слишком много перечитываний за час. Попробуйте позже",
};

/** Замечания, которые важнее остальных в своём списке: идут первыми и не выпадают при лимите (чат — первые три) */
const FIRST_CODES = ["scan_ocr_check_designation"];
const rank = (code: string) => (FIRST_CODES.includes(code) ? 0 : 1);

/** Причины пропуска значения при переносе в Лабораторию (skipped[].reason, _SKIP_TEXT бэкенда) */
const SKIP_REASONS: Record<string, string> = {
  no_key: "нет поля Лаборатории",
  unit_unknown: "единица не распознана",
  unit_missing: "нет единицы",
  invalid_value: "значение не подходит полю",
  pair_not_supported: "пара компонентов не поддерживается",
  replaced: "заменено другим значением",
};

/** Ошибка to-lab: текст по коду; для nothing_applied — причины пропуска на языке сайта. */
/** Текст ошибки to-lab по коду. Без кода: 5xx или обрыв после отправки — исход неизвестен (transfer_unconfirmed). */
export function toLabErrorText(detail: { code?: string; message?: string; skipped?: { reason?: string }[] } | undefined, status?: unknown): string {
  const unknownOutcome = typeof status === "number" ? status >= 500 : status === "FETCH_ERROR" || status === "TIMEOUT_ERROR";
  const code = detail?.code ?? (unknownOutcome ? "transfer_unconfirmed" : "network");
  const base = errorText(code, detail?.message);
  if (code !== "nothing_applied") return base;
  const reasons = [...new Set((detail?.skipped ?? []).map((x) => x.reason).filter((r): r is string => Boolean(r)))];
  if (!reasons.length) return base;
  return t("{text}: {reasons}", { text: base, reasons: reasons.map((r) => (SKIP_REASONS[r] ? t(SKIP_REASONS[r]) : r)).join(getLang() === "zh" ? "、" : ", ") });
}

/** Служебные строки читателя (параметры чтения, не предупреждения): пользователю не показываем.
 *  csv_dialect — «encoding=utf-8; delimiter=,; decimal=.» (api/user_files_readers/table.py). */
const READER_SERVICE_CODES = new Set(["csv_dialect"]);
/** Сообщение вида «ключ=значение; ключ=значение» без кода из словаря — тоже техническая строка чтения */
const KEY_VALUE_LINE = /^\s*[a-z_]+=[^;=]*(?:;\s*[a-z_]+=[^;=]*)*;?\s*$/i;

/** Предупреждения документа для карточки «Как я понял» — без служебных параметров чтения */
export function visibleDocErrors<T extends { code: string; message?: string | null }>(errors: readonly T[]): T[] {
  return errors.filter((err) => !READER_SERVICE_CODES.has(err.code) && !(!ERRORS[err.code] && err.message && KEY_VALUE_LINE.test(err.message)));
}

/** Информационные коды читателей: после них чтение полное (_INFO в table.py, INFO_CODES в base.py и dxf.py) */
const INFO_CODES = new Set([
  "macro_ignored", "formula_computed", "hidden_sheet",
  "macros_ignored", "embedded_objects_ignored", "hidden_ignored", "dwg_converted", "units_guess",
  // фрагмент КОМПАС .frw: фамилии с инициалами скрыты намеренно — это примечание, а не потеря данных
  "persons_hidden",
  // расчётный файл: Abaqus и Nastran единиц не хранят
  "units_not_in_file",
  // расчётный файл: длинная таблица передана не целиком; в .vtu несколько частей Piece
  "table_truncated", "pieces",
  // скан: обозначение прочитано без дообученной модели — сверить с чертежом (поле «Обозначение» помечено, docItems)
  "scan_ocr_check_designation",
]);
/** Тексты примечаний по коду; для остальных — сообщение сервера */
const INFO_TEXTS: Record<string, string> = {
  macro_ignored: "Макросы не выполнялись",
  formula_computed: "Формулы пересчитаны",
  hidden_sheet: "В файле есть скрытый лист",
  units_not_in_file: "Единицы в файле не указаны",
  persons_hidden: "Фамилии из файла не показываются",
  scan_ocr_check_designation: "Прочитано без дообученной модели: сверьте обозначение с чертежом",
};

/** Коды, которые всегда предупреждение, даже при status=ok: часть данных файла не выдана (усечение, лимиты) */
const ALWAYS_WARN_CODES = new Set(["values_truncated", "streams_truncated", "no_supported_records"]);
export function isAlwaysWarning(code: string): boolean {
  return ALWAYS_WARN_CODES.has(code) || code.endsWith("_limit");
}

/** Замечания документа: warnings — оранжевые предупреждения, notes — серые примечания.
 *  Примечание — код из INFO_CODES или любой код при status=ok: читатель сам счёл замечание некритичным.
 *  Коды усечения и лимитов (isAlwaysWarning) — всегда предупреждение. */
export function splitDocErrors<T extends { code: string; message?: string | null }>(doc: { status?: string | null; errors: readonly T[] }): { warnings: T[]; notes: T[] } {
  const warnings: T[] = [];
  const notes: T[] = [];
  const ordered = [...visibleDocErrors(doc.errors)].sort((a, b) => rank(a.code) - rank(b.code));
  for (const err of ordered) (!isAlwaysWarning(err.code) && (INFO_CODES.has(err.code) || doc.status === "ok") ? notes : warnings).push(err);
  return { warnings, notes };
}

export function noteText(code: string, message?: string | null): string {
  const known = INFO_TEXTS[code];
  if (known) return t(known);
  return message || (ERRORS[code] ? t(ERRORS[code]) : code);
}

export function errorText(code: string | null | undefined, message?: string | null): string {
  if (!code) return message || t("Не удалось прочитать файл");
  const known = ERRORS[code];
  if (known) return t(known);
  return message || t("Ошибка: {code}", { code });
}

/** «Ещё N значений — проверьте» с правильной формой «значение / значения / значений» (en — по n = 1) */
export function foldedLabel(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  const one = getLang() === "ru" ? mod10 === 1 && mod100 !== 11 : n === 1;
  if (one) return t("Ещё {n} значение — проверьте", { n });
  if (getLang() === "ru" && mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return t("Ещё {n} значения — проверьте", { n });
  return t("Ещё {n} значений — проверьте", { n });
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
