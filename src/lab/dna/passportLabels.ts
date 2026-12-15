import { getLang, getLocale, t } from "../../i18n/i18n";
import { formatQuantity } from "../../utils/units";
import { formatSeconds } from "../launch/launchUi";
import { femMessage } from "./limitations";

/** Подписи паспорта вместо сырых ключей отчёта (ревью #270): раздел «Расчёты», метод проверки, класс изделия,
 *  статусы МКЭ и соответствия. Неизвестный ключ — как есть (запасной вариант, как у критериев). */

const CYRILLIC = /[А-Яа-яЁё]/;
/** Свободный текст сервера по-русски: на ru — как есть, на en/zh не выводим (перевода нет) */
export const serverText = (value: string | null | undefined): string | null =>
  !value ? null : getLang() !== "ru" && CYRILLIC.test(value) ? null : value;

const KEY_LABELS: Record<string, string> = {
  method: "Метод",
  zapusk_kb_version: "Версия базы знаний",
  thermo_source: "Термодинамика",
  thermo_backend: "Расчётный модуль",
  fallback_reason: "Почему запасная модель",
  status: "Статус",
  message: "Сообщение",
  queued_at: "Поставлен в очередь",
  started_at: "Начат",
  finished_at: "Завершён",
  wait_s: "Ожидание в очереди",
  duration_s: "Длительность",
};
/** Служебные поля отчёта — пользователю не нужны */
const HIDDEN = new Set(["llm", "schema", "title", "job_id", "updated_at", "reason", "plan", "concurrent_limit", "limitations"]);

const METHODS: Record<string, string> = {
  zapusk_kb: "База знаний ЗАПУСК",
  Bartz: "формула Барца",
  Lame: "формулы Ламе",
  "NASA CEA (IAC, равновесие)": "NASA CEA (IAC, равновесие)",
};
const THERMO: Record<string, string> = { cea: "NASA CEA (равновесие)" };
/** Расчётный модуль термодинамики (mcp-server/tools/thermochemistry.py, agent/engine_calc.py): сервер пишет по-русски,
 *  на en/zh строку не прячем, а переводим (smoke после #274) */
const BACKEND_WORDS: [RegExp, string][] = [
  [/равновесное расширение/g, "равновесное расширение"],
  [/равновесие/g, "равновесие"],
  [/замороженный состав/g, "замороженный состав"],
  [/аналитическая модель \(запасная\)/g, "аналитическая модель (запасная)"],
  [/запасная аналитическая модель/g, "запасная аналитическая модель"],
];
export function thermoBackendLabel(raw: string): string | null {
  if (!raw) return null;
  if (getLang() === "ru" || !CYRILLIC.test(raw)) return raw;
  let out = raw;
  for (const [re, key] of BACKEND_WORDS) out = out.replace(re, t(key));
  if (!CYRILLIC.test(out)) return out;
  // незнакомые русские слова: оставляем латинскую часть (название модуля и версию), без пустых скобок
  const latin = out.replace(/[А-Яа-яЁё][А-Яа-яЁё\s-]*/g, "").replace(/\(\s*[,;]?\s*\)/g, "").replace(/,\s*\)/g, ")").replace(/\(\s*,\s*/g, "(").replace(/\s{2,}/g, " ").trim();
  return latin || null;
}
const CALC_STATUS: Record<string, string> = {
  ok: "выполнен",
  done: "выполнен",
  queued: "в очереди",
  running: "выполняется",
  not_run: "не запускался",
  skipped: "пропущен",
  error: "ошибка",
  failed: "ошибка",
};
const CLASSES: Record<string, string> = { lre: "Жидкостный ракетный двигатель", universal: "Универсальный класс" };
const CONFORMANCE: Record<string, string> = {
  checked: "проверено сервером",
  deviated: "есть отклонения",
  not_checked: "не проверялось",
  unknown: "не известно",
};
const MODES: Record<string, string> = { partwise: "по деталям", assembly: "сборкой", single: "одной деталью" };
const ENGINES: Record<string, string> = { cadquery: "CadQuery", build123d: "build123d", freecad: "FreeCAD" };

const pick = (map: Record<string, string>, key: string | null | undefined) => (key ? (map[key] ? t(map[key]) : key) : "—");

export const methodLabel = (method: string | null | undefined): string | null =>
  method ? (METHODS[method] ? t(METHODS[method]) : serverText(method)) : null;
export const calcStatusLabel = (status: string | null | undefined) => pick(CALC_STATUS, status);
export const conformanceLabel = (status: string | null | undefined) => pick(CONFORMANCE, status);
export const modeLabel = (mode: string | null | undefined) => pick(MODES, mode);
export const engineLabel = (engine: string | null | undefined) => pick(ENGINES, engine);
/** Класс изделия: подпись сервера на ru, словарь на en/zh, иначе код */
export function classLabel(id: string | null | undefined, title?: string | null): string | null {
  if (!id) return title ? serverText(title) : null;
  if (title && getLang() === "ru") return title;
  return CLASSES[id] ? t(CLASSES[id]) : id;
}

const date = (iso: string) => new Date(iso).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" });
function value(key: string, raw: unknown): string | null {
  if (raw == null || raw === "") return null;
  if (key === "method") return methodLabel(String(raw));
  if (key === "thermo_source") return THERMO[String(raw)] ? t(THERMO[String(raw)]) : t("запасная аналитическая модель");
  if (key === "status") return calcStatusLabel(String(raw));
  if (key === "thermo_backend") return thermoBackendLabel(String(raw));
  if (key === "message" && typeof raw === "string") return femMessage(raw) ?? serverText(raw);
  if (key.endsWith("_at") && typeof raw === "string") return date(raw);
  if (key.endsWith("_s") && typeof raw === "number") return formatSeconds(raw);
  if (typeof raw === "number") return formatQuantity(raw);
  if (typeof raw === "boolean") return raw ? t("да") : t("нет");
  return serverText(String(raw));
}

/** Строки «Расчётов» (engineering, level2): только скалярные поля, подписью, без служебных и пустых */
export function calcRows(report: Record<string, unknown> | null | undefined): [string, string][] {
  const rows: [string, string][] = [];
  for (const [key, raw] of Object.entries(report ?? {})) {
    if (HIDDEN.has(key) || (raw != null && typeof raw === "object")) continue;
    const shown = value(key, raw);
    if (shown) rows.push([KEY_LABELS[key] ? t(KEY_LABELS[key]) : key, shown]);
  }
  return rows.slice(0, 10);
}
