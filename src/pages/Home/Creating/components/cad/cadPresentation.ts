import type { CadState, EngineeringCheck, JsonValue } from '../../../../../types/apiTypes/CadTypes';
import type { DialogDraft } from '../../../../../types/apiTypes/DialogTypes';
import { getLang, getLocale, t } from '../../../../../i18n/i18n';
import { booleanLabel } from '../../../../../utils/units';

export interface CadPresentation {
  cad: CadState;
  notes: string[];
  confirmedDraft?: DialogDraft;
}
export const cadKey = (cad: CadState) => `${cad.conversation_id}:${cad.version}`;
export function isCadState(value: unknown, owner: string): value is CadState {
  if (!value || typeof value !== 'object') return false;
  const cad = value as Partial<CadState>;
  return typeof cad.id === 'string' && cad.id.length > 0 && cad.conversation_id === owner
    && Number.isInteger(cad.version) && Number(cad.version) > 0
    && Boolean(cad.params && typeof cad.params === 'object' && !Array.isArray(cad.params))
    && Boolean(cad.files && typeof cad.files === 'object' && !Array.isArray(cad.files))
    && typeof cad.created_at === 'string';
}
export function mergeCadVersions(owner: string | null, ...groups: (CadState | undefined | null)[][]): CadState[] {
  if (!owner) return [];
  const versions = new Map<number, CadState>();
  for (const group of groups) for (const cad of group) if (isCadState(cad, owner)) {
    const previous = versions.get(cad.version);
    versions.set(cad.version, previous ? { ...previous, ...cad, generation_report: cad.generation_report ?? previous.generation_report } : cad);
  }
  return [...versions.values()].sort((a, b) => a.version - b.version);
}
export function readPath(value: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((item, key) => item && typeof item === 'object' ? (item as Record<string, unknown>)[key] : undefined, value);
}
export function engineValue(value: unknown, key: string): unknown {
  return readPath(value, key) ?? readPath(value, `engine_conditions.${key}`);
}
/** «N элементов» с учётом склонений: ru — три формы, en — one/other, zh — без форм. */
function itemsCount(n: number): string {
  let key = '{n} элементов';
  if (getLang() === 'ru') {
    const mod10 = n % 10, mod100 = n % 100;
    if (mod10 === 1 && mod100 !== 11) key = '{n} элемент';
    else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) key = '{n} элемента';
  } else if (n === 1) key = '{n} элемент';
  return t(key, { n });
}
/** Значение для показа; key — путь параметра (T220: extra_features — «включены/выключены»). */
export function scalar(value: unknown, key?: string): string {
  if (value == null) return '—';
  if (typeof value === 'boolean') return booleanLabel(key, value);
  if (typeof value === 'number') return value.toLocaleString(getLocale(), { maximumFractionDigits: 20 });
  if (typeof value === 'object') return Array.isArray(value) ? itemsCount(value.length) : t('Объект');
  return String(value);
}
export function materialComparison({ cad, confirmedDraft }: CadPresentation) {
  const report = cad.generation_report;
  const requested = engineValue(confirmedDraft?.params, 'material')
    ?? engineValue(report?.conformance?.target_params, 'material') ?? engineValue(report?.requested_params, 'material');
  const applied = engineValue(cad.params, 'material') ?? engineValue(report?.applied_params, 'material');
  return { requested, applied, differs: requested != null && applied != null && requested !== applied };
}
export function progressPercent(step: number, total: number): number | null {
  return Number.isFinite(step) && Number.isFinite(total) && total > 0 ? Math.max(0, Math.min(100, Math.round(step / total * 100))) : null;
}
export function leafEntries(value: unknown, prefix = ''): [string, JsonValue][] {
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, item]): [string, JsonValue][] => {
    const path = prefix ? `${prefix}.${key}` : key;
    if (item && typeof item === 'object' && !Array.isArray(item)) return leafEntries(item, path);
    return [[path, item as JsonValue]];
  });
}

/** T189: итог проверок модели для статуса карточки. Раньше «Модель создана» горела зелёным и при fail. */
/** unchecked — харнесс упал целиком (checks_summary.verdict error, checks пустые): зелёным не показываем */
export type CadVerdictKind = 'ok' | 'warn' | 'fail' | 'unchecked';
export interface CadVerdict {
  kind: CadVerdictKind;
  /** Сколько проверок не пройдено и сколько с предупреждением (по checks_summary или списку checks) */
  failed: number;
  warned: number;
  /** Главная причина — первая непройденная проверка (или первое предупреждение) */
  main: EngineeringCheck | null;
  /** Текст ошибки харнесса из checks_summary.error (не переводится) */
  error: string | null;
}
const FAIL = new Set(['fail', 'error']);
export function cadVerdict(presentation: CadPresentation): CadVerdict {
  const report = presentation.cad.generation_report;
  const summary = report?.checks_summary ?? null;
  const checks = (report?.checks ?? []).filter((check): check is EngineeringCheck => Boolean(check && typeof check === 'object'));
  const failedChecks = checks.filter((check) => FAIL.has(String(check.verdict)));
  const warnedChecks = checks.filter((check) => check.verdict === 'warn');
  const counts = summary?.counts ?? {};
  const failed = Math.max((counts.fail ?? 0) + (counts.error ?? 0), summary?.fails?.length ?? 0, failedChecks.length);
  const warned = Math.max(counts.warn ?? 0, warnedChecks.length);
  // Сначала проверки из списка fails сводки, в его порядке: это главные причины отказа
  const byId = new Map(checks.map((check) => [check.check, check]));
  const main = summary?.fails?.map((id) => byId.get(id)).find(Boolean) ?? failedChecks[0] ?? warnedChecks[0] ?? null;
  const verdict = String(summary?.verdict ?? '');
  const error = typeof summary?.error === 'string' && summary.error.trim() ? summary.error.trim() : null;
  const kind: CadVerdictKind = verdict === 'fail' || failed > 0 ? 'fail'
    : verdict === 'error' ? 'unchecked'
      : verdict === 'warn' || warned > 0 ? 'warn' : 'ok';
  return { kind, failed, warned, main, error };
}

/** #452: сохранённый вариант серии, для которого прочность, нагрев и течение не считались (design.physics_not_run). */
export function variantPhysicsNotRun(presentation: CadPresentation): boolean {
  const list = presentation.cad.generation_report?.design?.physics_not_run;
  return Array.isArray(list) && list.length > 0;
}
