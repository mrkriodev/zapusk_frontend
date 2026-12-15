import { t } from "../../i18n/i18n";

/** Раздел «Ограничения» паспорта (smoke после #274): строки ограничений метода и предупреждений построения разбираем
 *  на группы «Критично» / «Предупреждения» / «Справочно»; замечания построителя вида «[warn] CODE @ path: текст —
 *  подсказка» (harness/violation.py, as_note) — бейдж уровня и подпись по словарю кодов, путь — в подробностях;
 *  строки с внутренними ключами чертежа — в свёрнутый блок «Технические детали построения». Свободный текст
 *  бэкенда (по-русски) выводим как есть на всех языках. */

export type Level = "error" | "warn" | "info";
export type Group = "critical" | "warning" | "info";

/** Кусок текста строки: обычный текст или сырой ключ, для которого нет подписи (выводится моноширинным) */
export type TextPart = string | { key: string };

export interface LimitItem {
  raw: string;
  /** Текст для показа: известные внутренние ключи заменены подписями */
  parts: TextPart[];
  group: Group;
  /** Замечание построителя: уровень, код, адрес и текст */
  level?: Level;
  code?: string;
  path?: string;
  message?: string;
  /** Граница применимости метода (method_limitations): не уходит в «Технические детали построения» */
  method?: boolean;
}

export interface ParsedLimitations {
  groups: Record<Group, LimitItem[]>;
  technical: string[];
}

export const GROUP_ORDER: Group[] = ["critical", "warning", "info"];
export const GROUP_TITLES: Record<Group, string> = { critical: "Критично", warning: "Предупреждения", info: "Справочно" };
export const LEVEL_TITLES: Record<Level, string> = { error: "ошибка", warn: "предупреждение", info: "справка" };
const LEVEL_GROUP: Record<Level, Group> = { error: "critical", warn: "warning", info: "info" };

/** Коды замечаний построителя и проверок (harness/checks.py, harness/cad.py, constraints/materials.py) */
const CODES: Record<string, string> = {
  WALL_OVERHEATED: "Стенка перегрета",
  OVER_SERVICE_TEMPERATURE: "Температура выше рабочей для материала",
  PINN_WALL_ESTIMATE_OUT_OF_RANGE: "Оценка нейросети (PINN) вне области применимости",
  STRUCTURAL_PINN_FAILED: "Прочность стенки не подтверждена нейросетью (PINN)",
  WALL_TOO_THIN: "Стенка слишком тонкая",
  MEASURED_WALL_TOO_THIN: "Измеренная стенка тоньше допустимой",
  THICKNESS_NOT_MEASURED: "Толщина стенки не измерена",
  HOT_WALL_UNPRINTABLE: "Огневая стенка тоньше печатаемой",
  CHANNEL_TOO_NARROW: "Канал охлаждения слишком узкий",
  CHANNEL_TOO_SHALLOW: "Канал охлаждения слишком мелкий",
  CHANNEL_DEEPER_THAN_CAP: "Канал охлаждения глубже допустимого",
  CHANNEL_DEEPER_THAN_CLAMP: "Глубина канала охлаждения ограничена",
  TOO_MANY_CHANNELS: "Слишком много каналов охлаждения",
  RELIEF_BREACHES_WALL: "Рельеф прорезает стенку",
  RELIEF_TOO_FINE: "Рельеф слишком мелкий для печати",
  INTERFACE_NOT_BUILT: "Стык деталей не построен",
  DOES_NOT_FIT_PRINTER: "Деталь не помещается в принтер",
  CAD_PART_ACCEPTANCE: "Деталь не прошла приёмку",
};
/** Коды с суффиксом (CAD_PORT_BLOCKED_<id> и т. п.) */
const CODE_PREFIXES: [string, string][] = [
  ["CAD_PORT_BLOCKED_", "Канал порта перекрыт"],
  ["CAD_PORT_MATERIAL_", "Недостаточно материала вокруг порта"],
  ["CAD_PORT_OUTER_", "Материал за внешним радиусом порта"],
];

export function codeLabel(code: string): string {
  if (CODES[code]) return t(CODES[code]);
  const prefix = CODE_PREFIXES.find(([p]) => code.startsWith(p));
  return prefix ? t(prefix[1]) : code;
}

const CODED = /^\[(error|warn|info)\]\s+([A-Z][A-Z0-9_]*)\s+@\s+(\S+?):\s*([\s\S]*)$/;
/** Внутренние ключи чертежа: chamber.wall_thickness=…, nozzle.ring_with_holes, ribs.inside_start_offset, cooling_jacket↔convergent */
const INTERNAL = [/\b[a-z]+\.[a-z_]+\s*=/, /\b[a-z]{3,}(?:_[a-z]+)+\b/, /\b[a-z]+\.[a-z]+_[a-z_]+\b/, /↔/];
const CRITICAL = /не проходит|нарушени|недействител|не обеспечивает|не подтвердил|выше максимальн|выше предела/i;
const REFERENCE = /^(справочно|что можно сделать)/i;
const WARNING = /возможн|близко к критич|неопределённ|неопределенн|вне области|не учитыва|без осевой|только проверка/i;

export function parseLimit(raw: string): LimitItem | null {
  const line = raw.trim();
  if (!line) return null;
  const m = CODED.exec(line);
  if (m) {
    const level = m[1] as Level;
    const message = m[4].trim();
    return { raw: line, parts: humanizeKeys(message), group: LEVEL_GROUP[level], level, code: m[2], path: m[3], message };
  }
  const group: Group = REFERENCE.test(line) ? "info" : CRITICAL.test(line) ? "critical" : WARNING.test(line) ? "warning" : "info";
  return { raw: line, parts: humanizeKeys(line), group };
}

/** Подписи внутренних ключей чертежа и проверок внутри строк бэкенда. Строки — свободный русский текст сервера,
 *  поэтому и подписи по-русски, без перевода (на en/zh такие строки пока выводятся как есть). */
const KEY_TEXT: Record<string, string> = {
  sigma_vm: "эквивалентное напряжение σ (Мизес)",
  wall_thickness: "толщина стенки",
  "chamber.wall_thickness": "толщина стенки камеры",
  "dimensions.chamber.wall_thickness": "толщина стенки камеры",
  cooling_channels: "каналы охлаждения",
  cooling_jacket: "рубашка охлаждения",
  convergent: "сужающаяся часть",
  divergent: "расширяющаяся часть",
  throat: "горло",
  "nozzle.ring_with_holes": "кольцо сопла с отверстиями",
  nozzle_ring_with_holes: "кольцо сопла с отверстиями",
  "lre.wall_pressure_stress": "прочность огневой стенки от давления охладителя",
  "fem.thermal_max_temperature": "максимальная температура (МКЭ)",
  "fem.static_yield": "предел текучести (МКЭ)",
  "fem.modal_frequency": "собственная частота (МКЭ)",
};
const KEY_TOKEN = /\b[a-z][a-z0-9]*(?:[._][a-z0-9]+)+(?:↔[a-z][a-z0-9_.]*)?\b(\s*=\s*)?/g;
/** Похоже на ключ, а не на обозначение в тексте («e_t», «registry.csv») */
const looksLikeKey = (token: string) => /[a-z]{3,}_[a-z]|[a-z]+\.[a-z]+_[a-z]/.test(token) || token.includes("↔");

export function humanizeKeys(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(KEY_TOKEN)) {
    const token = m[0].replace(/\s*=\s*$/, "");
    const label = token.includes("↔")
      ? token.split("↔").map((k) => KEY_TEXT[k]).every(Boolean) ? token.split("↔").map((k) => KEY_TEXT[k]).join(" ↔ ") : null
      : KEY_TEXT[token] ?? null;
    if (!label && !looksLikeKey(token)) continue;
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(label ?? { key: token });
    if (m[1]) parts.push(" = ");
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  // соседние строки склеиваем
  return parts.reduce<TextPart[]>((acc, p) => {
    if (typeof p === "string" && typeof acc[acc.length - 1] === "string") acc[acc.length - 1] += p;
    else acc.push(p);
    return acc;
  }, []);
}

export const isTechnical = (line: string): boolean => !CODED.test(line.trim()) && INTERNAL.some((re) => re.test(line));

/** limitations.items паспорта (api/lab_dna.py limitation_items, d45): уровень задаёт сервер, текст — на языке ?lang= */
export interface LimitationApiItem {
  level?: string | null;
  code?: string | null;
  path?: string | null;
  text?: string | null;
  text_ru?: string | null;
  params?: Record<string, unknown> | null;
}
const API_GROUP: Record<string, Group> = { error: "critical", critical: "critical", warning: "warning", warn: "warning", info: "info" };
/** Строки «Ограничений» в items: границы методов и предупреждения (исследование, неподтверждённые значения
 *  и инженерный запас паспорт показывает в своих блоках) */
const LIMIT_PATH = /^limitations\.(method_limitations|warnings)\[/;

/** Строка с уровнем сервера: уровень — из items, разбор кода и ключей — как у строки */
function fromApi(item: LimitationApiItem): LimitItem | null {
  const text = String(item.text || item.text_ru || "").trim();
  const parsed = parseLimit(text);
  if (!parsed) return null;
  const group = API_GROUP[String(item.level ?? "")];
  const method = String(item.path ?? "").startsWith("limitations.method_limitations");
  return { ...parsed, group: group ?? parsed.group, method };
}

/** Есть ли в ответе структурированные строки «Ограничений» */
export const apiLimitItems = (items: unknown): LimitationApiItem[] =>
  Array.isArray(items) ? items.filter((i): i is LimitationApiItem => !!i && typeof i === "object" && LIMIT_PATH.test(String((i as LimitationApiItem).path ?? ""))) : [];

/** Разбор «Ограничений». Важность — по уровню сервера (limitations.items); без items (старые паспорта) — по тексту,
 *  но границы метода (method_limitations) без кода замечания — «Справочно», как на сервере (smoke после #276:
 *  «Материалы: [σ] = σ0,2(T)/1,2 … нарушение» и «1D-регенеративка: без осевой…» — методические заметки). */
export function parseLimitations(lines: string[], opts: { methodLines?: string[]; items?: unknown } = {}): ParsedLimitations {
  const api = apiLimitItems(opts.items);
  const parsed: LimitItem[] = [];
  if (api.length) {
    for (const item of api) {
      const p = fromApi(item);
      if (p) parsed.push(p);
    }
  } else {
    const method = new Set((opts.methodLines ?? []).map((l) => l.trim()));
    for (const raw of lines) {
      const p = parseLimit(raw);
      if (!p) continue;
      const isMethod = method.has(p.raw);
      parsed.push(isMethod ? { ...p, group: p.code ? p.group : "info", method: true } : p);
    }
  }
  const groups: Record<Group, LimitItem[]> = { critical: [], warning: [], info: [] };
  const technical: string[] = [];
  const seen = new Set<string>();
  for (const item of parsed) {
    const line = item.raw;
    if (!line || seen.has(line)) continue;
    seen.add(line);
    // Сначала важность (ревью #275): критичное и предупреждения видны всегда, даже со snake_case-ключами внутри;
    // в «Технические детали построения» уходят только справочные строки построителя с внутренними ключами
    if (item.group === "info" && !item.method && isTechnical(line)) { technical.push(line); continue; }
    groups[item.group].push(item);
  }
  return { groups, technical };
}

/** Блок research паспорта (lab/research.py, assess): недостающие знания и где их взять */
export interface ResearchGap {
  id?: string;
  kind?: string;
  kind_title?: string;
  title?: string;
  why?: string;
  where?: string[];
}
export interface ResearchBlock {
  message?: string | null;
  status_title?: string | null;
  gaps?: ResearchGap[] | null;
}

const KINDS: Record<string, string> = {
  input: "данные изделия (ДНК)",
  material_data: "данные материала",
  method: "методика / модель",
  criterion: "критерий приёмки",
  standard: "стандарт",
  golden: "эталонные задачи",
};
export const gapKindLabel = (gap: ResearchGap): string | null =>
  gap.kind && KINDS[gap.kind] ? t(KINDS[gap.kind]) : gap.kind_title || gap.kind || null;

export function researchBlock(value: unknown): ResearchBlock | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const block = value as ResearchBlock;
  const gaps = Array.isArray(block.gaps) ? block.gaps.filter((g) => g && typeof g === "object") : [];
  return { message: typeof block.message === "string" ? block.message : null, status_title: block.status_title ?? null, gaps };
}

/** «Исследователь ЗАПУСК: сбор источников…» — место, где знания собирает Исследователь: ссылкой */
export const RESEARCHER = /^Исследователь(?:\s+ЗАПУСК)?\s*:?\s*/;

/** «Сообщение» МКЭ уровня 2: «fem.thermal_max_temperature: fail; fem.static_yield: info» */
const FEM_CHECKS: Record<string, string> = {
  "fem.thermal_max_temperature": "Максимальная температура",
  "fem.static_yield": "Предел текучести",
  "fem.modal_frequency": "Собственная частота",
};
/** Статус проверки МКЭ — шаблоном целиком: «не проходит» в других местах сайта переведено по-другому (zh «不可行») */
const FEM_STATUS: Record<string, string> = {
  pass: "{name} — проходит",
  ok: "{name} — проходит",
  warn: "{name} — есть замечания",
  fail: "{name} — не проходит",
  info: "{name} — справочно",
  error: "{name} — ошибка расчёта",
  not_run: "{name} — не выполнялась",
  skipped: "{name} — пропущена",
};
const FEM_MESSAGE = /^\s*[a-z][\w.]*\s*:\s*[a-z_]+\s*(?:;\s*[a-z][\w.]*\s*:\s*[a-z_]+\s*)*;?\s*$/;

export function femMessage(message: string): string | null {
  if (!FEM_MESSAGE.test(message)) return null;
  return message.split(";").map((part) => part.trim()).filter(Boolean).map((part) => {
    const [key, status] = part.split(":").map((s) => s.trim());
    const name = FEM_CHECKS[key] ? t(FEM_CHECKS[key]) : key;
    return FEM_STATUS[status] ? t(FEM_STATUS[status], { name }) : `${name} — ${status}`;
  }).join("; ");
}
