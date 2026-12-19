import { t } from '../../../../../i18n/i18n';

// P3 (T151): замечания харнесса приходят строкой Violation.as_note() бэкенда:
// «[warn] WALL_OVERHEATED @ chamber: стенка 3346 K выше допустимой 657 K — подсказка».
// Показываем уровень и название замечания словами, деталь — по-русски/на языке сайта, затем текст сервера.

export type Severity = 'info' | 'warn' | 'error';
export interface ParsedViolation { severity: Severity; code: string; address: string | null; message: string }

const NOTE = /^\s*\[(info|warn|error)\]\s+([A-Z][A-Z0-9_]*)\s*(?:@\s*([^\s:]+))?\s*:\s*([\s\S]*)$/;

export function parseViolation(text: string): ParsedViolation | null {
  const m = NOTE.exec(text);
  if (!m) return null;
  const address = m[3] && m[3] !== '—' ? m[3] : null;
  return { severity: m[1] as Severity, code: m[2], address, message: m[4].trim() };
}

/** Названия кодов harness/checks.py (бэкенд, ветка dev). Неизвестный код — показываем сам код. */
export const VIOLATION_TITLES: Record<string, string> = {
  WALL_TOO_THIN: 'Стенка тоньше допустимой для печати',
  CHANNEL_TOO_NARROW: 'Каналы охлаждения слишком узкие для печати',
  CHANNEL_TOO_SHALLOW: 'Каналы охлаждения слишком мелкие для печати',
  CHANNEL_DEEPER_THAN_CLAMP: 'Глубина каналов выше предельной',
  CHANNEL_DEEPER_THAN_CAP: 'Глубина каналов выше рекомендуемой',
  TOO_MANY_CHANNELS: 'Слишком много каналов охлаждения',
  WALL_OVERHEATED: 'Перегрев стенки',
  OVER_SERVICE_TEMPERATURE: 'Температура выше рабочей для материала',
  STRUCTURAL_PINN_FAILED: 'Запас прочности не подтверждён',
  RELIEF_TOO_FINE: 'Рельеф слишком мелкий для печати',
  RELIEF_BREACHES_WALL: 'Рельеф прорезает стенку',
  HOT_WALL_UNPRINTABLE: 'Огневая стенка тоньше допустимой для печати',
  DOES_NOT_FIT_PRINTER: 'Деталь не помещается в принтер',
  THICKNESS_NOT_MEASURED: 'Толщина стенок не измерена',
  MEASURED_WALL_TOO_THIN: 'Измеренная стенка тоньше допустимой',
  INTERFACE_NOT_BUILT: 'Стык деталей не построен',
};

/** Детали из spec.COMPONENT_REGISTRY бэкенда. */
const PARTS: Record<string, string> = {
  chamber: 'Камера',
  cooling_channels: 'Каналы охлаждения',
  cooling_jacket: 'Рубашка охлаждения',
  injector_head: 'Форсуночная головка',
  inlet_flange: 'Входной фланец',
  convergent: 'Конфузор',
  throat: 'Критическое сечение',
  nozzle: 'Сопло',
  stiffening_ribs: 'Рёбра жёсткости',
  stiffener_rings: 'Кольца жёсткости',
  nozzle_ring_with_holes: 'Кольцо сопла с отверстиями',
};

/** d50: состав замечаний построения по уровню; строка без кода — «к сведению». */
export function severityCounts(texts: string[]): Record<Severity, number> {
  const out: Record<Severity, number> = { error: 0, warn: 0, info: 0 };
  for (const text of texts) out[parseViolation(text)?.severity ?? 'info'] += 1;
  return out;
}

/** «ошибок: 1 · предупреждений: 2 · к сведению: 2» — только ненулевые уровни. */
export function severityBreakdown(texts: string[]): string {
  const c = severityCounts(texts);
  return [
    c.error ? t('ошибок: {count}', { count: c.error }) : null,
    c.warn ? t('предупреждений: {count}', { count: c.warn }) : null,
    c.info ? t('к сведению: {count}', { count: c.info }) : null,
  ].filter(Boolean).join(' · ');
}

export const SEVERITY_LABELS: Record<Severity, string> = { info: 'К сведению', warn: 'Предупреждение', error: 'Ошибка' };

export function violationTitle(code: string): string {
  return VIOLATION_TITLES[code] ? t(VIOLATION_TITLES[code]) : code;
}

/** Деталь или адрес параметра: «chamber» → «Камера», «dimensions.nozzle.cone.wall_thickness» → «Сопло · cone.wall_thickness». */
export function violationPart(address: string | null): string | null {
  if (!address) return null;
  const path = address.replace(/^dimensions\./, '').split('.');
  const part = PARTS[path[0]];
  if (!part) return address;
  return path.length > 1 ? `${t(part)} · ${path.slice(1).join('.')}` : t(part);
}
