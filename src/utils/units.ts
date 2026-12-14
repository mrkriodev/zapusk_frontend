import { getLang, getLocale, t } from '../i18n/i18n';
import { localizeUnit } from '../modelplace/specLabels';
import { propellantLabel } from '../pages/Home/Creating/components/chat/clarifyOptionsData';

// T189: единицы и значения в Лаборатории — в одном виде. Сервер отдаёт то «mm», то «мм», то «MPa»:
// localizeUnit даёт русское обозначение словаря и переводит его на язык сайта.
/** T191: подпись, которую сервер уже отдал на языке запроса (?lang): unit_label, option_labels, checks[].title.
 * Для ru/en — основная. zh сервер пока отдаёт по-английски, поэтому для zh — словарь фронта. Пустая — нет подписи. */
export function serverLabel(label: string | null | undefined): string | null {
  const text = typeof label === 'string' ? label.trim() : '';
  return text && getLang() !== 'zh' ? text : null;
}

/** Обозначение единицы на языке сайта: «mm» → «мм» (ru) / «mm» (en). Безразмерная «1» — пусто.
 * serverUnit — unit_label сервера (T191); старый бэкенд его не присылает — тогда словарь фронта. */
export function unitLabel(unit: string | null | undefined, serverUnit?: string | null): string {
  const fromServer = serverLabel(serverUnit);
  if (fromServer) return fromServer;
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
export function formatQuantity(value: number, unit?: string | null, maximumFractionDigits = 3, serverUnit?: string | null): string {
  const label = unitLabel(unit, serverUnit);
  // Неразрывный пробел между числом и единицей — как у сервера (T191) и Intl
  return label ? `${formatNumber(value, maximumFractionDigits)}\u00a0${label}` : formatNumber(value, maximumFractionDigits);
}

const PROPELLANT_KEYS = new Set(['fuel', 'oxidizer']);

/** Подпись варианта поля: option_labels сервера (T191), иначе коды топлива и окислителя — словами
 * по словарю фронта («Kerosene» → «керосин»), остальное (марки материалов) как есть. */
/** T220: подписи «вкл/выкл» для булевых полей, где «Да/Нет» звучит неестественно (ключ — последний сегмент пути). */
const BOOLEAN_LABELS: Record<string, [on: string, off: string]> = {
  extra_features: ['включены', 'выключены'],
};

/** Булево значение поля на языке сайта: «включены/выключены» для extra_features, иначе «Да/Нет». */
export function booleanLabel(key: string | null | undefined, value: boolean): string {
  const pair = key ? BOOLEAN_LABELS[key.split('.').pop() ?? key] : undefined;
  return t(pair ? pair[value ? 0 : 1] : value ? 'Да' : 'Нет');
}

export function optionLabel(key: string, value: string, labels?: Record<string, string> | null): string {
  return serverLabel(labels?.[value]) ?? (PROPELLANT_KEYS.has(key) ? propellantLabel(value) : value);
}
