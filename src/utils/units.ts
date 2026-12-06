import { getLocale, t } from '../i18n/i18n';
import { localizeUnit } from '../modelplace/specLabels';
import { propellantLabel } from '../pages/Home/Creating/components/chat/clarifyOptionsData';

// T189: единицы и значения в Лаборатории — в одном виде. Сервер отдаёт то «mm», то «мм», то «MPa»:
// localizeUnit даёт русское обозначение словаря и переводит его на язык сайта.
/** Обозначение единицы на языке сайта: «mm» → «мм» (ru) / «mm» (en). Безразмерная «1» — пусто. */
export function unitLabel(unit: string | null | undefined): string {
  if (!unit || unit.trim() === '1' || unit.trim() === '-') return '';
  const known = localizeUnit(unit);
  // Неизвестная латиница остаётся как есть; русское обозначение («мм») переводится словарём на язык сайта
  return known && known !== unit ? known : t(unit.trim());
}

/** Число на языке сайта: без «.0», с десятичной запятой для ru и разделителем разрядов. */
export function formatNumber(value: number, maximumFractionDigits = 3): string {
  return value.toLocaleString(getLocale(), { maximumFractionDigits });
}

/** Число с единицей: «5 000 Н», «1 591 К». */
export function formatQuantity(value: number, unit?: string | null, maximumFractionDigits = 3): string {
  const label = unitLabel(unit);
  return label ? `${formatNumber(value, maximumFractionDigits)} ${label}` : formatNumber(value, maximumFractionDigits);
}

const PROPELLANT_KEYS = new Set(['fuel', 'oxidizer']);

/** Подпись варианта поля: коды топлива и окислителя — словами («Kerosene» → «керосин»), остальное как есть. */
export function optionLabel(key: string, value: string): string {
  return PROPELLANT_KEYS.has(key) ? propellantLabel(value) : value;
}
