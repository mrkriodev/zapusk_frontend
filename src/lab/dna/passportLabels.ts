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

/** Методы проверок класса ЖРД (lab/classes/lre_checks.py): свободный текст сервера, на en/zh — по словарю */
const LRE_METHODS: Record<string, string> = {
  "идеальная формула тяги, pa = 101,325 кПа": "идеальная формула тяги, pa = 101,325 кПа",
  "парабола Рао, углы θn/θe по рис. 4-14": "парабола Рао, углы θn/θe по рис. 4-14",
  "p_мин тракта против p_крит": "p_мин тракта против p_крит",
  "Tb < Tsat(p) по тракту (CoolProp)": "Tb < Tsat(p) по тракту (CoolProp)",
  "балка с заделкой между рёбрами σ = Δp·(w/t)²/2, [σ] при Twg макс.": "балка с заделкой между рёбрами σ = Δp·(w/t)²/2, [σ] при Twg макс.",
  "FreeCAD → gmsh → CalculiX, одна сетка": "FreeCAD → gmsh → CalculiX, одна сетка",
  "запасная аналитическая модель (табличное γ)": "запасная аналитическая модель (табличное γ)",
};
/** Ключи проверок внутри текста метода (сверка уровней, lab/crosscheck.py) — подписи по lab/classes/lre_checks.py */
const CHECK_KEYS: Record<string, string> = {
  "lre.thermochemistry": "термохимия",
  "lre.nozzle": "контур сопла",
  "lre.harness": "правила геометрии и печати",
  "lre.material_temperature": "макс. расчётная T материала стенки",
  "lre.cooling_solution": "1D-расчёт охлаждения",
  "lre.twg": "температура огневой стенки Twg",
  "lre.dp_over_pc": "потери давления в тракте",
  "lre.coolant_outlet_pressure": "давление на выходе тракта",
  "lre.wall_pressure_stress": "прочность огневой стенки",
  "lre.rp1_coking": "коксование RP-1",
  "lre.rp1_film": "завеса RP-1",
  "lre.coolant_pressure": "докритическое кипение охладителя",
  "lre.boiling": "кипение охладителя",
  "fem.static_yield": "прочность МКЭ (статика)",
  "fem.modal_frequency": "собственные частоты МКЭ",
  "fem.thermal_max_temperature": "максимальная температура МКЭ",
};
/** Корреляции теплоотдачи охладителя (agent/engine_calc.py, regen_cooling.correlation) */
const CORRELATIONS: Record<string, string> = {
  gnielinski: "корреляция Гнелински",
  sieder_tate: "корреляция Зидера — Тейта",
  dittus_boelter: "корреляция Диттуса — Боэлтера",
  huzel_h2: "корреляция Хузела для водорода",
};
/** Источники проверок: служебные ключи ядра — подписью, номера реестра (NTRS-…, IN-01) — как есть */
const SOURCES: Record<string, string> = {
  zapusk_kb: "База знаний ЗАПУСК",
  "zapusk_kb.materials": "Справочник материалов ЗАПУСК",
  ...CORRELATIONS,
};
/** Внутри фразы («Прочие непройденные проверки zapusk_kb») — без заглавной и без падежа */
const INLINE: Record<string, string> = { zapusk_kb: "ЗАПУСК", "zapusk_kb.materials": "справочник материалов ЗАПУСК" };
const keyLabel = (key: string) => (CHECK_KEYS[key] ? t(CHECK_KEYS[key]) : key);
const correlationLabel = (key: string) => (CORRELATIONS[key] ? t(CORRELATIONS[key]) : key);

/** «1D-регенеративка zapusk_kb, газ — Бартц[, охладитель — gnielinski]» (lre_checks._method_1d) */
const REGEN_1D = /^1D-регенеративка zapusk_kb, газ — Бартц(?:, охладитель — ([\w.-]+))?$/;
/** «|v1 − v2| / |v2|, v1 — lre.twg (ур. 1b), v2 — fem.thermal_max_temperature (ур. 2)» (lab/crosscheck.py) */
const CROSSCHECK = /^\|v1 − v2\| \/ \|v2\|, v1 — (\S+) \(ур\. (\w+)\), v2 — (\S+) \(ур\. (\w+)\)$/;

export function methodLabel(method: string | null | undefined): string | null {
  if (!method) return null;
  if (METHODS[method]) return t(METHODS[method]);
  if (LRE_METHODS[method]) return t(LRE_METHODS[method]);
  const regen = REGEN_1D.exec(method);
  if (regen) {
    const base = t("1D-расчёт регенеративного охлаждения (база знаний ЗАПУСК), газ — формула Барца");
    return regen[1] ? `${base}${t(", охладитель — {name}", { name: correlationLabel(regen[1]) })}` : base;
  }
  const cross = CROSSCHECK.exec(method);
  if (cross) return t("|v1 − v2| / |v2|, v1 — {a} (ур. {la}), v2 — {b} (ур. {lb})", { a: keyLabel(cross[1]), la: cross[2], b: keyLabel(cross[3]), lb: cross[4] });
  return serverText(replaceKeys(method));
}

/** Известные служебные ключи в свободном тексте сервера (метод, заголовок проверки) — подписями */
export const replaceKeys = (text: string): string =>
  text.replace(/\b[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+\b|\b[a-z]+_[a-z0-9_]+\b/g, (key) =>
    INLINE[key] ? t(INLINE[key]) : CHECK_KEYS[key] ? t(CHECK_KEYS[key]) : CORRELATIONS[key] ? t(CORRELATIONS[key]) : key);

/** Подпись источника проверки: строка или {id, registry_id} */
export function sourceLabel(source: string | { id?: string | null; registry_id?: string | null }): string {
  const id = typeof source === "string" ? source : source.id || source.registry_id || "";
  return SOURCES[id] ? t(SOURCES[id]) : id;
}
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
