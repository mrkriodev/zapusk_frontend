import { Suspense, useState } from 'react';
import { lazyChunk } from '../../../../../utils/lazyChunk';
import { variantsWatchUntil } from './compare/variantsWatch';
import type { CapabilityField, ProductCapability } from '../../../../../types/apiTypes/CapabilityTypes';
import type { GenerationMismatch } from '../../../../../types/apiTypes/CadTypes';
import { FileBox, Rotate3d } from 'lucide-react';
import { cadVerdict, engineValue, variantPhysicsNotRun, leafEntries, materialComparison, scalar } from './cadPresentation';
import type { CadVerdict } from './cadPresentation';
import { formatQuantity, optionLabel, unitLabel } from '../../../../../utils/units';
import type { CadPresentation } from './cadPresentation';
import { t } from '../../../../../i18n/i18n';
import { parseViolation, severityBreakdown } from './violations';
import ModelThumbnail from '../../../../../viewer/ModelThumbnail';
import { useHumanSpec } from '../../../../../modelplace/specLabels';
import DnaBar from '../../../../../lab/dna/DnaBar';
import { hasLabDna } from '../../../../../lab/dna/dnaUi';

// Разбор замечаний as_note() — ленивый чанк: до загрузки строка показывается как есть (главный чанк — не больше +1 кБ)
const ViolationText = lazyChunk(() => import('./ViolationText'));
// T175: сравнение CadQuery и PicoGK — отдельный чанк, только когда сервер прислал compare
const DualCompare = lazyChunk(() => import('./compare/DualCompare'));
const Violation = ({ text }: { text: string }) => <Suspense fallback={<span className="whitespace-pre-wrap break-words">{text}</span>}><ViolationText text={text} /></Suspense>;

const operationLabels: Record<string, string> = { set_cooling_channels_circular: 'Круглые каналы охлаждения', fillet: 'Скругление', chamfer: 'Фаска' };

function DataValue({ value, path }: { value: unknown; path?: string }) {
  if (value && typeof value === 'object') return <details><summary className="cursor-pointer text-muted">{scalar(value)}</summary><dl className="mt-2 space-y-1 border-l border-line pl-3">{Object.entries(value).map(([key, item]) => <div key={key} className="min-w-0"><dt className="break-all text-xs text-muted">{key}</dt><dd className="break-words"><DataValue value={item} /></dd></div>)}</dl></details>;
  return <>{scalar(value, path)}</>;
}
function ParameterTable({ value, fields }: { value: unknown; fields: CapabilityField[] }) {
  const entries = leafEntries(value);
  const known = entries.filter(([path]) => fields.some((field) => field.key === path || `engine_conditions.${field.key}` === path || `component_params.${field.key}` === path));
  const unknown = entries.filter(([path]) => !known.some(([key]) => key === path));
  const render = (items: typeof entries) => <dl className="mt-2 space-y-2">{items.map(([path, item]) => {
    const field = fields.find((field) => [field.key, `engine_conditions.${field.key}`, `component_params.${field.key}`].includes(path));
    return <div key={path} className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 border-b border-line pb-1"><dt className="break-words text-muted">{field?.label ?? path}{field?.unit ? ` (${field.unit})` : ''}</dt><dd className="min-w-0 break-words"><DataValue value={item} path={path} /></dd></div>;
  })}</dl>;
  return entries.length ? <>{render(known)}{unknown.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-muted">{t('Другие поля ({count})', { count: unknown.length })}</summary>{render(unknown)}</details>}</> : <p className="mt-2 text-muted">{t('Данные отсутствуют')}</p>;
}
function Changes({ rows, fields }: { rows: GenerationMismatch[]; fields: CapabilityField[] }) {
  return <div className="mt-2 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="text-muted"><th className="p-2">{t('Параметр')}</th><th className="p-2">{t('Запрошено')}</th><th className="p-2">{t('Применено')}</th></tr></thead><tbody>{rows.map((row, index) => {
    const field = fields.find((field) => field.key === row.path || `engine_conditions.${field.key}` === row.path || `component_params.${field.key}` === row.path);
    return <tr key={`${row.path}-${index}`} className="border-t border-line align-top"><th className="max-w-44 break-words p-2 font-normal text-ink-2">{field?.label ?? row.path}{field?.unit ? ` (${field.unit})` : ''}</th><td className="max-w-44 break-words p-2"><DataValue value={row.requested} /></td><td className="max-w-44 break-words p-2"><DataValue value={row.applied} /></td></tr>;
  })}</tbody></table></div>;
}
type CardStatus = 'ok' | 'warn' | 'deviated' | 'fail' | 'unchecked' | 'not_run';
const STATUS_STYLE: Record<CardStatus, string> = {
  ok: 'bg-accent-soft text-accent-text ring-1 ring-accent/30',
  warn: 'bg-warning-soft text-warning ring-1 ring-warning/30',
  deviated: 'bg-warning-soft text-warning ring-1 ring-warning/30',
  fail: 'bg-danger-soft text-danger ring-1 ring-danger/30',
  unchecked: 'bg-warning-soft text-warning ring-1 ring-warning/30',
  not_run: 'bg-panel-3 text-ink-2 ring-1 ring-line',
};
const STATUS_TEXT: Record<CardStatus, () => string> = {
  ok: () => t('Модель создана'),
  warn: () => t('Создана, есть замечания'),
  deviated: () => t('Есть отклонения'),
  fail: () => t('Создана, не проходит проверку'),
  unchecked: () => t('Создана, проверки не выполнены'),
  not_run: () => t('Проверки не выполнены'),
};
/** Главная причина отказа и сводка: «Температура огневой стенки Twg: 1 591 К при пределе 1 033 К» */
function VerdictNote({ verdict }: { verdict: CadVerdict }) {
  const { main, failed, warned } = verdict;
  const value = typeof main?.value === 'number' ? formatQuantity(main.value, main.unit, 1, main.unit_label) : null;
  const limit = typeof main?.limit === 'number' ? formatQuantity(main.limit, main.unit, 1, main.unit_label) : null;
  const reason = main?.title ? value && limit ? t('{title}: {value} при пределе {limit}', { title: main.title, value, limit }) : main.title : null;
  return <div role="alert" data-cad-verdict className="mt-3 rounded-lg border border-danger/30 bg-danger-soft p-2.5 text-danger">
    {reason && <p className="font-medium">{reason}</p>}
    <p className="mt-0.5 text-xs">{warned > 0 ? t('Не пройдено проверок: {failed} · с оговорками: {warned}', { failed, warned }) : t('Не пройдено проверок: {failed}', { failed })}</p>
  </div>;
}
/** Харнесс упал целиком: модель есть, но инженерные проверки не выполнены */
function UncheckedNote({ error }: { error: string | null }) {
  return <div role="alert" data-cad-verdict="unchecked" className="mt-3 rounded-lg border border-warning/30 bg-warning-soft p-2.5 text-warning">
    <p className="font-medium">{t('Инженерные проверки не выполнены из-за ошибки — пригодность модели не подтверждена.')}</p>
    {error && <details className="mt-1 text-xs"><summary className="cursor-pointer">{t('Подробности ошибки')}</summary><p className="mt-0.5 break-words font-mono">{error}</p></details>}
  </div>;
}
export default function CadResultCard({ presentation, products, detailsOpen = false, onView, conversationId, latest = false }: {
  presentation: CadPresentation;
  conversationId?: string;
  /** T208: последняя версия диалога — свежей карточке ждём варианты ядер (опрос …/variants) */
  latest?: boolean;
  onView?: () => void;
  products?: ProductCapability[];
  detailsOpen?: boolean;
}) {
  const { cad, notes } = presentation;
  const report = cad.generation_report;
  const productId = cad.params.product_id ?? 'engine_assembly';
  const product = products?.find((item) => item.id === productId);
  const fields = product?.fields ?? [];
  const material = materialComparison(presentation);
  const mismatches = report?.conformance?.mismatches ?? [];
  // #452: вариант серии без расчётов — пометка своей строкой из словаря, серверная копия в замечаниях не дублируется
  const physicsNotRun = variantPhysicsNotRun(presentation);
  const physicsNote = physicsNotRun ? report?.design?.physics_note : undefined;
  const warnings = [...new Set([...(report?.warnings ?? []), ...(report?.conformance?.warnings ?? [])])]
    .filter((text) => !physicsNote || text !== physicsNote);
  // Сначала ошибки, затем предупреждения: в короткий список попадает главное
  const rank = (text: string) => ({ error: 0, warn: 1, info: 2 })[parseViolation(text)?.severity ?? 'info'];
  // Только «к сведению» — рамка нейтральная: жёлтая — когда есть ошибка или предупреждение (ревью #300)
  const notesTone = warnings.some((text) => rank(text) < 2) ? 'warn' : 'info';
  const shortWarnings = [...warnings].sort((a, b) => rank(a) - rank(b)).slice(0, 2);
  const deviated = material.differs || mismatches.length > 0 || report?.conformance?.status === 'deviated';
  // T189: зелёный — только если проверки пройдены; при fail — красный, при замечаниях или отклонениях — жёлтый
  const verdict = cadVerdict(presentation);
  // #452: зелёные проверки у варианта, для которого физика не считалась, — нейтральный «Проверки не выполнены»;
  // жёлтые «Есть отклонения» важнее, но пометка-строка остаётся (variantNote)
  const variantNote = physicsNotRun && verdict.kind === 'ok';
  const status: CardStatus = verdict.kind === 'fail' ? 'fail' : verdict.kind === 'unchecked' ? 'unchecked'
    : deviated ? 'deviated' : variantNote ? 'not_run' : verdict.kind === 'warn' ? 'warn' : 'ok';
  const previewId = cad.conversation_id || conversationId;
  // T208: срок ожидания вариантов фиксируется при первом показе (по часам сервера); у старых версий его нет
  const [watchUntil] = useState(() => variantsWatchUntil(cad, latest));
  // Сравнение пришло опросом, а в cad.compare его ещё нет
  const [liveCompare, setLiveCompare] = useState(false);
  const watching = watchUntil != null && latest;
  const compare = (cad.compare?.enabled === true || liveCompare) && previewId ? previewId : null;
  const hasPreview = Boolean(!compare && onView && cad.files?.stl && previewId);
  const previewTitle = product ? `CAD v${cad.version} · ${product.label}` : `CAD v${cad.version}`;
  const principal = ['thrust_N', 'Pc_MPa', 'fuel', 'oxidizer', 'expansion_ratio'];
  // Без /capabilities подпись и единица — из глоссария параметров, а не ключ (T151-13)
  const human = useHumanSpec();
  return <section className="w-full min-w-0 overflow-hidden rounded-2xl bg-panel p-4 text-sm text-ink ring-1 ring-line/70" aria-label={t('CAD v{version} результат', { version: cad.version })}>
    <div className="-mx-4 -mt-4 mb-1 flex flex-wrap items-center justify-between gap-2 bg-panel-2 px-4 py-3"><h3 className="flex flex-wrap items-center gap-2 text-[15px] font-medium text-ink"><FileBox className="h-[18px] w-[18px]" strokeWidth={1.7} />CAD v{cad.version}{product ? ` · ${product.label}` : ''}{cad.restored_from != null && <span data-restored-from={cad.restored_from} className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-text">{t('восстановлена из v{version}', { version: cad.restored_from })}</span>}</h3><span className="flex items-center gap-2">{onView && !hasPreview && !compare && <button type="button" onClick={onView} className="flex items-center gap-1 rounded-full bg-card px-2.5 py-0.5 text-xs font-medium text-ink ring-1 ring-line transition-colors hover:bg-panel-3"><Rotate3d className="h-3.5 w-3.5" strokeWidth={1.8} />{t('Просмотр 3D')}</button>}<span data-cad-status={status} className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_TEXT[status]()}</span></span></div>
    {status === 'fail' && <VerdictNote verdict={verdict} />}
    {status === 'unchecked' && <UncheckedNote error={verdict.error} />}
    {variantNote && <p data-variant-physics="not_run" className="mt-3 rounded-lg bg-panel-2 p-2.5 text-xs text-ink-2 ring-1 ring-line/70">{t('Прочность, нагрев и течение для варианта не считались')}</p>}
    {hasPreview && previewId && <button type="button" onClick={onView} aria-label={t('Просмотр 3D модели «{title}»', { title: previewTitle })} className="group relative mt-3 flex h-[88px] w-full items-center sm:w-1/2 justify-center overflow-hidden rounded-xl bg-[radial-gradient(circle_at_50%_40%,var(--color-card),var(--color-panel-3))] ring-1 ring-line/60 sm:h-[104px]">
      <ModelThumbnail conversationId={previewId} version={cad.version} title={previewTitle} />
      <span className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full bg-card/90 px-2.5 py-1 text-xs font-medium text-ink shadow-sm ring-1 ring-line/70 transition-colors group-hover:bg-accent-strong group-hover:text-white group-hover:ring-accent"><Rotate3d className="h-3.5 w-3.5" strokeWidth={1.8} />{t('Просмотр 3D')}</span>
    </button>}
    {(compare || (watching && previewId)) && <Suspense fallback={null}><DualCompare cad={cad} conversationId={(compare || previewId)!} title={previewTitle} watchUntil={watching ? watchUntil : null} onLive={setLiveCompare} /></Suspense>}
    {material.applied != null && <p className="mt-2">{t('Материал:')} <strong>{scalar(material.applied)}</strong></p>}
    {material.differs && <p role="alert" className="mt-2 rounded-lg border border-warning/30 bg-warning-soft p-2 text-warning">{t('Материал отличается от запрошенного: {requested} → {applied}.', { requested: scalar(material.requested), applied: scalar(material.applied) })}</p>}
    <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">{principal.map((key) => {
      const value = engineValue(cad.params, key) ?? engineValue(report?.applied_params, key);
      const field = fields.find((item) => item.key === key);
      const label = field?.label ?? human({ key, label: key, value: '' }).label;
      const unit = field ? field.unit : human({ key, label: key, value: '' }).unit;
      const shown = typeof value === 'number' ? formatQuantity(value, unit) : typeof value === 'string' ? optionLabel(key, value, field?.option_labels) : scalar(value);
      return value == null ? null : <div key={key}><dt className="text-xs text-muted">{label}</dt><dd className="mt-0.5 font-medium">{shown}{typeof value !== 'number' && unit ? ` ${unitLabel(unit)}` : ''}</dd></div>;
    })}</dl>
    {/* C1–C2 (zapusk #224): паспорт и ДНК — только если сервер их отдаёт */}
    {previewId && hasLabDna(cad) && <DnaBar cad={cad} conversationId={previewId} />}
    {mismatches.length > 0 && <p className="mt-3 text-warning">{t('Отклонений параметров: {count}', { count: mismatches.length })}</p>}
    {/* d50: это замечания построителя, а не инженерные проверки из строки вердикта — свой заголовок и состав по уровням,
        чтобы «Предупреждения (5)» не спорило со строкой вердикта; там проверки — «с оговорками», слово «предупреждений» только здесь */}
    {warnings.length > 0 && <div data-build-notes={warnings.length} data-build-notes-tone={notesTone} className={`mt-3 rounded-lg border p-2 text-xs ${notesTone === 'info' ? 'border-line text-ink-2' : 'border-warning/30 text-warning'}`}><h4 className="font-medium">{t('Замечания построения ({count})', { count: warnings.length })}{warnings.length > 1 && <span data-build-notes-breakdown className="font-normal text-ink-2">{` · ${severityBreakdown(warnings)}`}</span>}</h4>{shortWarnings.map((text, index) => <p key={index} className="mt-1"><Violation text={text} /></p>)}{warnings.length > shortWarnings.length && <p className="mt-1 text-muted">{t('Ещё {count} — в подробном отчёте', { count: warnings.length - shortWarnings.length })}</p>}</div>}
    {!report && <p className="mt-3 text-xs text-muted">{t('Отчёт генерации отсутствует')}</p>}
    <details open={detailsOpen} className="mt-3"><summary className="cursor-pointer font-medium text-accent-text hover:text-accent-text-hover">{t('Подробный отчёт CAD v{version}', { version: cad.version })}</summary>
      <div className="mt-3 space-y-4 text-xs">
        <div><h4 className="font-semibold">{t('Параметры опубликованной CAD-версии')}</h4><ParameterTable value={cad.params} fields={fields} /></div>
        {report && <>
          <div><h4 className="font-semibold">{t('Запрошенные параметры')}</h4><ParameterTable value={report.requested_params} fields={fields} /></div>
          <div><h4 className="font-semibold">{t('Параметры, переданные построителю')}</h4><ParameterTable value={report.applied_params} fields={fields} /></div>
          <div><h4 className="font-semibold">{t('Полученные размеры')}</h4><ParameterTable value={report.actual_dimensions} fields={fields} />{report.actual_expansion_ratio != null && <p className="mt-2">{t('Фактическая степень расширения: {value}', { value: scalar(report.actual_expansion_ratio) })}</p>}</div>
          <div><h4 className="font-semibold">{t('Соответствие параметрам')}</h4>{report.conformance ? <>{report.conformance.status === 'checked' && !deviated && <p className="mt-2">{t('Проверка соответствия выполнена сервером')}</p>}{mismatches.length ? <Changes rows={mismatches} fields={fields} /> : <p className="mt-2">{t('Сервер не перечислил отклонений')}</p>}<details className="mt-2"><summary className="cursor-pointer">{t('Данные проверки')}</summary><DataValue value={report.conformance} /></details></> : <p className="mt-2 text-muted">{t('Данные проверки соответствия отсутствуют')}</p>}</div>
          {(report.adjustments?.length ?? 0) > 0 && <div><h4 className="font-semibold">{t('Корректировки построителя')}</h4><Changes rows={report.adjustments ?? []} fields={fields} /></div>}
          <div><h4 className="font-semibold">{t('Выполненные операции')}</h4>{report.applied_operations?.length ? <ul className="mt-2 space-y-3">{report.applied_operations.map((operation, index) => <li key={index}><p className="font-medium text-ink-2">{operationLabels[String(operation.operation)] ? t(operationLabels[String(operation.operation)]) : String(operation.operation ?? t('Операция {n}', { n: index + 1 }))}</p>{operation.requested_size_mm != null && <p>{t('Запрошенный размер: {size} мм', { size: scalar(operation.requested_size_mm) })}</p>}{operation.actual_size_mm != null && <p>{t('Применённый размер: {size} мм', { size: scalar(operation.actual_size_mm) })}</p>}{operation.channel_count != null && <p>{t('Количество каналов: {count}', { count: scalar(operation.channel_count) })}</p>}<DataValue value={operation} /></li>)}</ul> : <p className="mt-2 text-muted">{t('Операции не указаны')}</p>}</div>
          {warnings.length > 0 && <div><h4 className="font-semibold">{t('Все замечания построения')}</h4><ul className="mt-2 list-disc space-y-2 pl-4">{warnings.map((warning, index) => <li key={index}><Violation text={warning} /></li>)}</ul></div>}
          {report.advisor_note && <div><h4 className="font-semibold">{t('Примечание построителя')}</h4><p className="mt-2 whitespace-pre-wrap break-words">{report.advisor_note}</p></div>}
          {report.validation && <details><summary className="cursor-pointer">{t('Дополнительная проверка геометрии')}</summary><DataValue value={report.validation} /></details>}
        </>}
        {notes.length > 0 && <div><h4 className="font-semibold">{t('Примечания задачи')}</h4>{notes.map((note, index) => <p key={index} className="mt-2"><Violation text={note} /></p>)}</div>}
      </div>
    </details>
  </section>;
}
