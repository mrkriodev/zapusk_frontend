import { booleanLabel, formatNumber, optionLabel } from '../../../../../utils/units';
import type { CapabilityField, ProductCapability } from '../../../../../types/apiTypes/CapabilityTypes';
import type { DialogDraft, DialogGeneration } from '../../../../../types/apiTypes/DialogTypes';
import type { JsonObject, JsonValue } from '../../../../../types/apiTypes/CadTypes';

/** Ключи условий двигателя, если каталог не вернул «ЖРД в сборе» (та же логика, что в CatalogHints). */
export const FALLBACK_ENGINE_KEYS = ['thrust_N', 'Pc_MPa', 'fuel', 'oxidizer', 'material', 'expansion_ratio', 'OF_ratio', 'safety_factor', 'Pe_MPa'];
const DIMENSION_UNITS = new Set(['мм', 'mm', '°', 'шт']);
/** T220: значения, которые сервер берёт по умолчанию, если в черновике поля нет (extra_features — по умолчанию вкл.) */
const FIELD_DEFAULTS: Record<string, JsonValue> = { extra_features: true };

/** unset — обязательное поле без значения; остальные пустые поля запуску не мешают. */
export type ValueStatus = 'confirmed' | 'proposed' | 'unset' | 'optional' | 'derived' | 'not_applicable';
export type GroupId = 'engine' | 'dimensions' | 'additional';
export type SpecStatus =
  | { kind: 'draft' }
  | { kind: 'ready' }
  | { kind: 'confirmed'; revision: number }
  | { kind: 'modified'; version: number | null };

export interface SpecRow {
  field: CapabilityField;
  value: JsonValue | undefined;
  display: string | null;
  status: ValueStatus;
  /** Требует внимания: значение не задано, а поле обязательно или его ждёт диалог. */
  attention: boolean;
}
export interface SpecGroup { id: GroupId; rows: SpecRow[] }
export interface SpecView {
  groups: SpecGroup[];
  filled: number;
  required: number;
  status: SpecStatus;
  /** Путь детали: по размерам или по условиям двигателя; null — у изделия один путь. */
  mode: 'dimensions' | 'conditions' | null;
}

const isObject = (value: unknown): value is JsonObject => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const present = (value: unknown) => value !== undefined && value !== null && value !== '';

function byPath(params: JsonObject, path: string): JsonValue | undefined {
  let value: JsonValue | undefined = params;
  for (const key of path.split('.')) {
    if (!isObject(value)) return undefined;
    value = value[key];
  }
  return value;
}

/** Значение поля из draft.params: для отдельных деталей — component_params / engine_conditions, иначе — путь в params. */
export function fieldValue(params: JsonObject, key: string, engineKey: boolean): JsonValue | undefined {
  const nested = engineKey ? params.engine_conditions : params.component_params;
  if (isObject(nested) && present(nested[key])) return nested[key];
  const direct = byPath(params, key);
  if (present(direct)) return direct;
  const other = engineKey ? params.component_params : params.engine_conditions;
  return isObject(other) && present(other[key]) ? other[key] : undefined;
}

export function engineKeySet(engine?: ProductCapability) {
  return new Set(engine?.fields?.map((field) => field.key) ?? FALLBACK_ENGINE_KEYS);
}

/** Разбивка полей по группам «Условия двигателя» / «Размеры детали» / «Дополнительно». */
export function groupFields(product: ProductCapability, engine?: ProductCapability): Record<GroupId, CapabilityField[]> {
  const fields = product.fields ?? [];
  if (product.input_policy === 'dimensions_or_engine_conditions') {
    const keys = engineKeySet(engine);
    return {
      engine: fields.filter((field) => keys.has(field.key)),
      dimensions: fields.filter((field) => !keys.has(field.key)),
      additional: [],
    };
  }
  // «ЖРД в сборе»: все поля — параметры двигателя, поэтому делим по обязательности и единицам.
  const engineKeys = new Set(FALLBACK_ENGINE_KEYS);
  const isEngine = (field: CapabilityField) => field.required || engineKeys.has(field.key);
  const isDimension = (field: CapabilityField) => !isEngine(field) && DIMENSION_UNITS.has(field.unit_raw ?? field.unit ?? '');
  return {
    engine: fields.filter(isEngine),
    dimensions: fields.filter(isDimension),
    additional: fields.filter((field) => !isEngine(field) && !isDimension(field)),
  };
}

export function formatValue(value: JsonValue | undefined, yes: string, no: string): string | null {
  if (!present(value)) return null;
  if (typeof value === 'boolean') return value ? yes : no;
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

interface ViewInput {
  product: ProductCapability;
  engine?: ProductCapability;
  draft: DialogDraft;
  generation?: DialogGeneration | null;
  /** Ревизия, которую пользователь подтвердил запуском в этой сессии. */
  launchedRevision?: number | null;
  /** Версия последней модели в диалоге. */
  latestVersion?: number | null;
  yes: string;
  no: string;
}

export function buildSpecView({ product, engine, draft, generation, launchedRevision, latestVersion, yes, no }: ViewInput): SpecView {
  const groups = groupFields(product, engine);
  const alternatives = product.input_policy === 'dimensions_or_engine_conditions';
  const params = isObject(draft.params) ? draft.params : {};
  const confirmed = new Set(draft.confirmed_fields ?? []);
  const missing = new Set(draft.missing_inputs ?? []);
  const summary = new Map((draft.summary ?? []).map((item) => [item.key, item]));

  const engineFilled = isObject(params.engine_conditions) && Object.keys(params.engine_conditions).length > 0;
  const mode = !alternatives ? null : draft.input_mode ?? (engineFilled ? 'conditions' : 'dimensions');
  const notApplicable = new Set(draft.not_applicable ?? []);
  const derived = new Set(draft.derived_inputs ?? []);
  // Деталь по размерам: материал нужен и ей, поэтому показываем его отдельно от условий двигателя
  if (mode === 'dimensions' && draft.not_applicable) {
    groups.additional = groups.engine.filter((field) => !notApplicable.has(field.key));
    groups.engine = groups.engine.filter((field) => notApplicable.has(field.key));
  }
  const engineKeys = new Set([...groups.engine, ...(alternatives ? groups.additional : [])].map((field) => field.key));

  // Обязательные поля называет сервер (required_inputs); для старого сервера: по fields.required, а для «размеры или условия двигателя» — по заполняемой группе.
  let requiredKeys: string[];
  if (draft.required_inputs) {
    requiredKeys = draft.required_inputs;
  } else if (alternatives) {
    if (engineFilled) {
      const engineRequired = new Set(engine?.fields?.filter((field) => field.required).map((field) => field.key) ?? []);
      requiredKeys = groups.engine.map((field) => field.key)
        .filter((key) => engineRequired.size ? engineRequired.has(key) : missing.has(key) || present(fieldValue(params, key, true)));
    } else {
      requiredKeys = groups.dimensions.map((field) => field.key);
    }
  } else {
    requiredKeys = (product.fields ?? []).filter((field) => field.required).map((field) => field.key);
  }
  const requiredSet = new Set(requiredKeys);

  const row = (field: CapabilityField): SpecRow => {
    const value = fieldValue(params, field.key, alternatives && engineKeys.has(field.key));
    const shown = summary.get(field.key);
    // T189: числа — на языке сайта (10 000, 0,01), коды топлива — словами (Kerosene → керосин)
    const fallback = !present(value) && !(shown && present(shown.value)) ? FIELD_DEFAULTS[field.key] : undefined;
    const raw = shown && present(shown.value) ? shown.value : present(value) ? value : fallback;
    const display = typeof raw === 'number' ? formatNumber(raw)
      : typeof raw === 'string' ? optionLabel(field.key, raw, field.option_labels)
      : typeof raw === 'boolean' ? (field.type === 'boolean' ? booleanLabel(field.key, raw) : raw ? yes : no)
      : formatValue(value, yes, no);
    // O/F по умолчанию для пары (zapusk #111): в params его нет, но сервер его предлагает и берёт в расчёт — «предложено», а не «не задано»
    // T220: то же для extra_features — без значения в черновике сервер строит с дополнительными деталями
    const byDefault = !present(value) && ((shown?.origin === 'default' && present(shown.value)) || fallback !== undefined);
    const empty: ValueStatus = requiredSet.has(field.key) || missing.has(field.key) ? 'unset'
      : notApplicable.has(field.key) ? 'not_applicable' : derived.has(field.key) ? 'derived' : 'optional';
    const status: ValueStatus = byDefault ? 'proposed' : !present(value) ? empty : confirmed.has(field.key) && !missing.has(field.key) ? 'confirmed' : 'proposed';
    return { field, value, display, status, attention: status === 'unset' };
  };
  const filled = requiredKeys.filter((key) => {
    // Сервер сам назвал обязательные и незаполненные: второго подсчёта нет
    if (draft.required_inputs) return !missing.has(key);
    const field = (product.fields ?? []).find((item) => item.key === key);
    return field && !missing.has(key) && present(fieldValue(params, key, alternatives && engineKeys.has(key)));
  }).length;

  // Серверная ревизия последнего запуска переживает перезагрузку; локальная — запасной вариант для старого бэкенда.
  const lastLaunch = generation?.active_draft_revision ?? generation?.launched_draft_revision ?? launchedRevision ?? null;
  let status: SpecStatus;
  if (lastLaunch != null && lastLaunch === draft.revision) {
    status = { kind: 'confirmed', revision: draft.revision };
  } else if ((lastLaunch != null && draft.revision > lastLaunch) || draft.baseline_version != null) {
    status = { kind: 'modified', version: draft.baseline_version ?? draft.base_version ?? latestVersion ?? null };
  } else if (draft.ready_to_generate) {
    status = { kind: 'ready' };
  } else {
    status = { kind: 'draft' };
  }

  // Для «размеры или условия двигателя» первой идёт заполняемая группа.
  const order: GroupId[] = mode === 'dimensions' ? ['dimensions', 'additional', 'engine'] : ['engine', 'dimensions', 'additional'];
  return {
    groups: order.map((id) => ({ id, rows: groups[id].map(row) })).filter((group) => group.rows.length > 0),
    filled,
    required: requiredKeys.length,
    status,
    mode,
  };
}

export type BlockReason =
  | { kind: 'fields'; labels: string[] }
  | { kind: 'question'; text: string | null }
  | { kind: 'style' }
  | { kind: 'unknown' };

/** Почему нельзя запустить: причина та же, по которой сервер держит ready_to_generate = false. */
export function blockReason(draft: DialogDraft, fields: CapabilityField[]): BlockReason | null {
  if (draft.ready_to_generate) return null;
  // Открытый вопрос важнее пустых полей: ответ на него нужен первым
  const blocker = draft.blockers?.find((item) => item.code !== 'missing_inputs') ?? draft.blockers?.[0];
  if (blocker?.code === 'style_choice') return { kind: 'style' };
  if (blocker && blocker.code !== 'missing_inputs') return { kind: 'question', text: blocker.text?.trim() || null };
  const labels = (blocker?.fields ?? draft.missing_inputs ?? []).map((key) => fields.find((field) => field.key === key)?.label ?? key);
  if (labels.length) return { kind: 'fields', labels };
  // Сервер без blockers: поля заполнены, а запуск закрыт — значит, ждёт ответ в диалоге
  return draft.missing_inputs ? { kind: 'question', text: null } : { kind: 'unknown' };
}

/** Команда диалога «задать деталь размерами» — на языке бэкенда. */
export const RESET_CONDITIONS_TEXT = 'Сбрось условия работы двигателя';

/** Текст уточнения для диалога: «<label>: <value> <unit>». Значения — на языке бэкенда. */
export function clarificationText(field: CapabilityField, raw: string) {
  const value = field.type === 'boolean' ? (raw === 'true' ? 'да' : 'нет') : raw.trim().replace(',', '.');
  // Строка для /chat — на языке бэкенда: исходные подпись и единица, а не перевод для показа (T151-15)
  const unit = field.unit_raw ?? field.unit;
  return `${field.label_raw ?? field.label}: ${value}${unit ? ` ${unit}` : ''}`;
}

/** Проверка ввода числа по minimum/maximum; возвращает null, если значение допустимо. */
export function numberProblem(field: CapabilityField, raw: string): 'nan' | 'integer' | 'min' | 'max' | null {
  if (field.type !== 'number' && field.type !== 'integer') return null;
  const number = Number(raw.trim().replace(',', '.'));
  if (!raw.trim() || !Number.isFinite(number)) return 'nan';
  if (field.type === 'integer' && !Number.isInteger(number)) return 'integer';
  if (field.minimum != null && number < field.minimum) return 'min';
  if (field.maximum != null && number > field.maximum) return 'max';
  return null;
}
