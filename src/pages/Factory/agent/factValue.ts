import { getLocale, t } from "../../../i18n/i18n";
import type { AgentFact } from "../../../types/apiTypes/FactoryAgentTypes";
import type { FactoryCatalog } from "../../../types/apiTypes/FactoryTypes";
import { cname } from "../factory";

/** Названия процессов, материалов и операций из справочника Фабрики (код → подпись на языке интерфейса) */
let CATALOG: Record<string, string> = {};
export function setFactCatalog(c: FactoryCatalog | undefined): void {
  if (!c) return;
  const m: Record<string, string> = {};
  for (const x of [...c.processes, ...c.materials, ...(c.inspection ?? []), ...(c.post_processing ?? [])]) m[x.code] = cname(x, x.code);
  CATALOG = m;
}
const named = (code: string): string | undefined => CATALOG[code];

/* Человеческий вид значения факта: «Камера 250 × 250 × 300 мм · 1 лазер · слой 30–60 мкм» */

const KEY_LABEL: Record<string, string> = {
  count: "Количество",
  process_code: "Технология",
  percent: "Процент",
  model: "Модель",
  envelope_mm: "Камера",
  lasers: "Лазеры",
  layer_um: "Слой",
  build_rate_cm3_h: "Производительность",
  as_built_tolerance_mm: "Точность без мехобработки",
  after_machining_mm: "После мехобработки",
  as_built_mm: "Без мехобработки",
  ra_um: "Шероховатость Ra",
  min_wall_mm: "Мин. стенка",
  materials: "Материалы",
  machines: "Машины",
  material_code: "Материал",
  grade: "Марка",
  supplier: "Поставщик",
  cert_no: "Сертификат",
  valid_until: "Действует до",
  param: "Параметр",
  process: "Процесс",
  code: "Вид",
  own: "Своими силами",
  partner: "Партнёр",
  lead_days: "Срок",
  kind: "Вид ставки",
  amount_kop: "Сумма",
  base_days: "Базовый срок",
  per_unit_days: "На единицу",
  queue_days: "Очередь",
  free_from: "Свободна с",
  load_pct: "Загруженность",
  value: "Значение",
  zone: "Зона",
};

const PARAM: Record<string, string> = {
  min_wall_mm: "Мин. стенка",
  min_hole_mm: "Мин. отверстие",
  max_overhang_deg: "Макс. нависание",
  max_aspect: "Макс. соотношение сторон",
  max_mass_kg: "Макс. масса",
};
const RATE_KIND: Record<string, string> = {
  machine_hour: "Машино-час",
  per_cm3: "За см³",
  per_kg: "За кг",
  setup: "Подготовка",
  post: "Постобработка",
  inspection: "Контроль",
  delivery_zone: "Доставка",
  rush: "Срочность",
};
const CODE: Record<string, string> = {
  heat_treatment: "Термообработка",
  hip: "ГИП",
  cnc: "Мехобработка ЧПУ",
  support_removal: "Удаление поддержек",
  cmm: "КИМ",
  ct: "Компьютерная томография",
  scan_3d: "3D-сканирование",
  dimensional: "Размерный контроль",
  slm: "SLM",
};
const UNIT_SUFFIX: Record<string, string> = { mm: "мм", um: "мкм", deg: "°", kg: "кг", cm3_h: "см³/ч", days: "раб. дн.", pct: "%" };

const n = (v: number) => v.toLocaleString(getLocale(), { maximumFractionDigits: 3 });
const rub = (kop: number) => `${(kop / 100).toLocaleString(getLocale(), { maximumFractionDigits: 2 })} ₽`;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function unitFor(key: string): string {
  if (key.endsWith("_mm")) return t("мм");
  if (key.endsWith("_um")) return t("мкм");
  if (key.endsWith("_deg")) return "°";
  if (key.endsWith("_kg")) return t("кг");
  if (key.endsWith("_cm3_h")) return t("см³/ч");
  if (key.endsWith("_days")) return t("раб. дн.");
  if (key.endsWith("_pct")) return "%";
  return "";
}

/** Значение одного поля → строка */
export function fieldText(key: string, v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (key === "envelope_mm" && typeof v === "object" && v && "x" in v) {
    const e = v as { x: number; y: number; z: number };
    return `${n(e.x)} × ${n(e.y)} × ${n(e.z)} ${t("мм")}`;
  }
  if (key === "amount_kop" && isNum(v)) return rub(v);
  if (key === "param" && typeof v === "string") return t(PARAM[v] ?? v);
  if (key === "kind" && typeof v === "string") return t(RATE_KIND[v] ?? v);
  if (key === "code" && typeof v === "string") return CODE[v] ? t(CODE[v]) : named(v) ?? v;
  if ((key === "process" || key === "process_code") && typeof v === "string") return named(v) ?? (CODE[v] ? t(CODE[v]) : v.toUpperCase());
  if (key === "material_code" && typeof v === "string") return named(v) ?? v;
  if (key === "own" && typeof v === "boolean") return v ? t("да") : t("нет, у партнёра");
  if (key === "valid_until" || key === "free_from") return typeof v === "string" ? new Date(v).toLocaleDateString(getLocale()) : String(v);
  if (Array.isArray(v)) {
    if (key === "layer_um" && v.length === 2 && v.every(isNum)) return `${n(v[0])}–${n(v[1])} ${t("мкм")}`;
    return v.map((x) => (typeof x === "string" ? (CODE[x] ? t(CODE[x]) : named(x) ?? x) : isNum(x) ? n(x) : String(x))).join(", ");
  }
  if (typeof v === "boolean") return v ? t("да") : t("нет");
  if (isNum(v)) {
    const u = unitFor(key);
    return u ? `${n(v)} ${u}` : n(v);
  }
  if (typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${t(KEY_LABEL[k] ?? k)}: ${fieldText(k, x)}`).join(", ");
  return String(v);
}

export const keyLabel = (k: string) => t(KEY_LABEL[k] ?? k);

/** Заголовок факта: модель машины, материал, параметр ограничения, вид ставки */
export function factTitle(f: AgentFact): string {
  const v = f.value;
  switch (f.fact_type) {
    case "machine": return String(v.model ?? t("Машина"));
    case "material": return [v.grade ?? (typeof v.material_code === "string" ? named(v.material_code) ?? v.material_code : undefined), v.supplier].filter(Boolean).join(" · ") || t("Материал");
    case "constraint": {
      const op = typeof v.op === "string" ? ` ${v.op} ` : " ";
      const unit = typeof v.unit === "string" ? ` ${t(UNIT_SUFFIX[v.unit] ?? v.unit)}` : "";
      return `${t(PARAM[String(v.param)] ?? String(v.param ?? ""))}${op}${isNum(v.value) ? n(v.value) : (v.value ?? "")}${unit}`;
    }
    case "tolerance": return `${t("Допуск")} · ${fieldText("process", v.process)}`;
    case "post_processing":
    case "inspection": return t(CODE[String(v.code)] ?? String(v.code ?? ""));
    case "rate": return `${t(RATE_KIND[String(v.kind)] ?? String(v.kind ?? ""))}${isNum(v.amount_kop) ? ` — ${rub(v.amount_kop)}${typeof v.unit === "string" ? ` / ${t(v.unit)}` : ""}` : ""}`;
    case "lead_time": return `${t("Срок")} · ${fieldText("process", v.process)}`;
    default: return f.key;
  }
}

/** Поля, которые не повторяем в деталях — они уже в заголовке */
const IN_TITLE: Record<string, string[]> = {
  machine: ["model", "machine_id"],
  material: ["grade", "supplier"],
  constraint: ["param", "op", "value", "unit", "scope"],
  rate: ["kind", "amount_kop", "unit", "currency"],
  post_processing: ["code"],
  inspection: ["code"],
  tolerance: ["process"],
  lead_time: ["process"],
};

export function factDetails(f: AgentFact): [string, string][] {
  const skip = new Set([...(IN_TITLE[f.fact_type] ?? []), "machine_id", "currency", "scope"]);
  // Без марки материал уже в заголовке
  if (f.fact_type === "material" && !f.value.grade) skip.add("material_code");
  const out: [string, string][] = [];
  for (const [k, v] of Object.entries(f.value)) {
    if (skip.has(k) || v === null || v === undefined) continue;
    out.push([keyLabel(k), fieldText(k, v)]);
  }
  const scope = f.value.scope as Record<string, unknown> | undefined;
  if (scope && typeof scope === "object") {
    if (scope.machine_id && typeof scope.machine_label === "string") out.unshift([t("Машина"), scope.machine_label]);
    if (scope.material_code) out.unshift([t("Материал"), fieldText("material_code", scope.material_code)]);
    if (scope.process_code) out.unshift([t("Технология"), fieldText("process_code", scope.process_code)]);
  }
  return out;
}

export type EditField = { key: string; path: string[]; value: string; numeric: boolean; kind: "text" | "number" | "rub" | "code" | "date" };

/** Служебное и то, что задаёт сам факт (вид ставки, параметр, единица): уже в заголовке окна, правке не подлежит */
const NOT_EDITABLE = new Set(["machine_id", "machine_label", "currency", "op", "param", "kind", "unit"]);
const CODE_FIELDS = new Set(["process", "process_code", "material_code"]);
const DATE_FIELDS = new Set(["valid_until", "free_from"]);

/** Редактируемые простые поля значения — для «Исправить». Деньги показываем в рублях, хранятся они в копейках. */
export function editableFields(f: AgentFact): EditField[] {
  const out: EditField[] = [];
  const walk = (obj: Record<string, unknown>, path: string[]) => {
    for (const [k, v] of Object.entries(obj)) {
      if (NOT_EDITABLE.has(k)) continue;
      const at = [...path, k];
      const key = at.join(".");
      if (isNum(v)) {
        if (k === "amount_kop") out.push({ key, path: at, value: String(v / 100), numeric: true, kind: "rub" });
        else out.push({ key, path: at, value: String(v), numeric: true, kind: "number" });
      } else if (typeof v === "string") {
        const code = CODE_FIELDS.has(k) || (k === "code" && path.length === 0);
        const kind = code ? "code" : DATE_FIELDS.has(k) ? "date" : "text";
        out.push({ key, path: at, value: kind === "date" ? v.slice(0, 10) : v, numeric: false, kind });
      } else if (v && typeof v === "object" && !Array.isArray(v) && path.length === 0) walk(v as Record<string, unknown>, [k]);
    }
  };
  walk(f.value, []);
  return out;
}

/** Число из поля правки → значение для сервера: рубли переводим в целые копейки */
export const editNumber = (f: EditField, x: number): number => (f.kind === "rub" ? Math.round(x * 100) : x);

/** Варианты для поля-кода из справочника Фабрики; текущий код остаётся в списке, даже если в справочнике его нет */
export function codeOptions(f: EditField, factType: string, c: FactoryCatalog | undefined): { code: string; label: string }[] {
  const last = f.path[f.path.length - 1];
  const list = !c ? [] : last === "material_code" ? c.materials : last === "code" ? (factType === "inspection" ? c.inspection : c.post_processing) ?? [] : c.processes;
  const out = list.map((x) => ({ code: x.code, label: cname(x, x.code) }));
  if (f.value && !out.some((x) => x.code === f.value)) out.unshift({ code: f.value, label: fieldText(last, f.value) });
  return out;
}

export function setPath(obj: Record<string, unknown>, path: string[], v: unknown): Record<string, unknown> {
  const copy = structuredClone(obj);
  let cur = copy as Record<string, unknown>;
  for (const p of path.slice(0, -1)) cur = cur[p] as Record<string, unknown>;
  cur[path[path.length - 1]] = v;
  return copy;
}

export const editLabel = (path: string[]) => {
  const shown = path[0] === "scope" ? path.slice(1) : path;
  const label = shown.map((p) => (p === "x" || p === "y" || p === "z" ? p.toUpperCase() : keyLabel(p))).join(" · ");
  const last = path[path.length - 1];
  const unit = last === "amount_kop" ? "₽" : unitFor(path[0] === "envelope_mm" ? "envelope_mm" : last);
  return unit ? `${label}, ${unit}` : label;
};
