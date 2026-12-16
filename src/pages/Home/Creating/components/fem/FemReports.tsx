import { Suspense, useEffect, useRef } from 'react';
import { lazyChunk } from '../../../../../utils/lazyChunk';
import { RefreshCcw } from 'lucide-react';
import { AccessSlot } from '../../../../../access/lazy';
import type { ConversationFem } from '../../hooks/useConversationFem';
import { canReviseFem } from '../../hooks/useConversationFem';
import { isFemPending } from '../../../../../api/repository/FemApi';
import type { JsonObject } from '../../../../../types/apiTypes/CadTypes';
import type { FemProgress, FemSummary } from '../../../../../types/apiTypes/FemTypes';
import { getLang, getLocale, t } from '../../../../../i18n/i18n';

// T151-2: выбор профиля материала нужен редко — отдельный чанк
const FemProfilePicker = lazyChunk(() => import('./FemProfilePicker'));
// T187: несовпадение профиля FEM и теплового расчёта — тоже редко
const FemProfileMismatch = lazyChunk(() => import('./FemProfileMismatch'));
const isMismatch = (detail: unknown) => (detail as { code?: unknown } | null)?.code === 'material_profile_mismatch';

/** 75 → «1 мин 15 с», 3725 → «1 ч 2 мин» */
function femDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return t('{n} с', { n: s });
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? t('{m} мин {s} с', { m, s: s % 60 }) : t('{m} мин', { m });
  return t('{h} ч {m} мин', { h: Math.floor(m / 60), m: m % 60 });
}

/** Известные eta_note бэкенда (api/fem_progress.py) — с переводом; незнакомые — как есть в ru, иначе общая фраза */
const ETA_NOTES: Record<string, string> = {
  'оценка появится после первых прогонов': 'оценка появится после первых прогонов',
  'расчёт идёт дольше обычного, оценка уточняется': 'расчёт идёт дольше обычного, оценка уточняется',
};
function etaNote(note: string | null | undefined, ru: boolean) {
  if (!note) return t('оценка появится после первых прогонов');
  if (ETA_NOTES[note]) return t(ETA_NOTES[note]);
  return ru ? note : t('оценка уточняется');
}

/** T187: этап, прошедшее время, ETA (или почему её нет) и признак «завис» для прогона в очереди/в работе */
function FemProgressBlock({ progress }: { progress: FemProgress }) {
  const ru = getLang() === 'ru';
  const eta = progress.eta_s != null ? t('осталось ≈ {time}', { time: femDuration(progress.eta_s) })
    : etaNote(progress.eta_note, ru);
  return (
    <div data-fem-progress className="mt-3 rounded-lg border border-line p-2 text-xs">
      <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
        <span>{progress.total > 0 && progress.step > 0 ? t('Этап {step} из {total}: {label}', { step: progress.step, total: progress.total, label: progress.label }) : progress.label}</span>
        {progress.stalled && <span data-fem-stalled className="rounded-full bg-warning-soft px-2 py-0.5 font-normal text-warning ring-1 ring-warning/30">{t('нет новых записей в журнале расчёта')}</span>}
      </p>
      <p className="mt-1 text-ink-2">
        {progress.elapsed_s != null && <span className="whitespace-nowrap">{t('Идёт {time}', { time: femDuration(progress.elapsed_s) })} · </span>}
        <span data-fem-eta className={progress.eta_s != null ? 'whitespace-nowrap' : undefined}>{eta}</span>
        {progress.timeout_s != null && <span className="whitespace-nowrap text-muted"> · {t('предел {time}', { time: femDuration(progress.timeout_s) })}</span>}
      </p>
    </div>
  );
}

/** T187: итог FEM разделён на прочность (σ при 20 °C) и тепловой расчёт версии. Старые прогоны — прежняя строка */
function FemVerdict({ summary }: { summary: FemSummary }) {
  const thermal = summary.thermal;
  const split = summary.strength_passes !== undefined || thermal !== undefined;
  if (!split) {
    return summary.passes == null ? null : <p className={`mt-3 font-medium ${summary.passes ? 'text-success' : 'text-warning'}`}>
      {summary.passes ? t('Прочностной критерий выполнен') : t('Прочностной критерий не выполнен')}
    </p>;
  }
  const strength = summary.strength_passes;
  const kelvin = (value?: number | null) => value == null ? '?' : `${Math.round(value)} K`;
  const thermalLine = !thermal ? t('Тепловой расчёт версии не найден — перегрев стенки не проверен')
    : thermal.applicable === false ? t('Тепловой расчёт сделан для другого профиля ({id}) — перегрев не проверен', { id: thermal.profile_id ?? '—' })
    : thermal.passes ? t('Тепловой расчёт ({id}): стенка {T} ≤ {limit}', { id: thermal.profile_id ?? '—', T: kelvin(thermal.T_wall_K), limit: kelvin(thermal.max_design_T_K) })
    : t('Тепловой расчёт ({id}): перегрев стенки {T} > {limit}', { id: thermal.profile_id ?? '—', T: kelvin(thermal.T_wall_K), limit: kelvin(thermal.max_design_T_K) });
  const thermalOk = thermal && thermal.applicable !== false ? thermal.passes : null;
  const tone = (ok: boolean | null | undefined) => ok == null ? 'text-ink-2' : ok ? 'text-success' : 'text-warning';
  return (
    <div data-fem-verdict className="mt-3">
      <p className={`font-medium ${tone(summary.passes)}`}>
        {summary.passes == null ? t('Итог FEM не определён') : summary.passes ? t('Итог FEM: проходит') : t('Итог FEM: не проходит')}
      </p>
      <ul className="mt-1 space-y-0.5 text-xs">
        <li data-fem-verdict-strength className={tone(strength)}>
          {strength == null ? t('Прочность при 20 °C не оценена') : strength ? t('Прочность при 20 °C: σmax ≤ [σ]') : t('Прочность при 20 °C: σmax > [σ]')}
        </li>
        <li data-fem-verdict-thermal className={tone(thermalOk)}>{thermalLine}</li>
      </ul>
    </div>
  );
}

const statusLabels: Record<string, string> = {
  queued: 'В очереди', running: 'Выполняется', ok: 'Расчёт завершён',
  failed: 'Ошибка расчёта', timed_out: 'Время расчёта истекло', cancelled: 'Расчёт отменён',
};
const buttonClass = 'rounded-full bg-card px-4 py-1.5 text-xs font-medium text-ink ring-1 ring-line transition-colors hover:bg-panel-2 disabled:cursor-not-allowed disabled:opacity-40';
const detailLabels: Record<string, string> = {
  message: 'Описание', description: 'Описание', type: 'Тип', severity: 'Уровень',
  recommendation: 'Рекомендация', reason: 'Причина', field: 'Параметр', path: 'Параметр',
  requested: 'Запрошено', applied: 'Применено', limit: 'Предел',
};
function detailText(item: JsonObject) {
  return Object.entries(item).map(([key, value]) => `${detailLabels[key] ? t(detailLabels[key]) : key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join('; ');
}

export default function FemReports({ fem, conversationId }: { fem: ConversationFem; conversationId: string | null }) {
  const generalError = conversationId ? fem.errors[conversationId] : null;
  const errorRef = useRef<HTMLLIElement>(null);
  // Ошибка запуска появляется в ленте после нажатия кнопки внизу — показываем её
  useEffect(() => { if (generalError) errorRef.current?.scrollIntoView({ block: 'nearest' }); }, [generalError]);
  return (
    <>
      {fem.profileChoice && <Suspense fallback={null}>{isMismatch(fem.profileChoice.detail)
        ? <FemProfileMismatch key={`m:${fem.profileChoice.conversationId}:${fem.profileChoice.version}`} fem={fem} choice={fem.profileChoice} />
        : <FemProfilePicker key={`${fem.profileChoice.conversationId}:${fem.profileChoice.version}`} fem={fem} choice={fem.profileChoice} />}</Suspense>}
      {(generalError || fem.historyError || fem.statusError || fem.capabilitiesError) && (
        <li ref={errorRef} className="mb-4 w-full rounded-2xl border border-warning/30 bg-warning-soft p-3 text-sm text-warning" role="status">
          <p>{generalError || (fem.capabilitiesError ? t('Не удалось проверить поддержку FEM.') : fem.historyError ? t('Не удалось загрузить историю FEM.') : t('Не удалось обновить статус FEM. Расчёт может продолжаться.'))}</p>
          <button type="button" onClick={fem.refresh} className={`${buttonClass} mt-2`}>{t('Обновить статус FEM')}</button>
        </li>
      )}
      {fem.runs.map((run) => {
        const pending = isFemPending(run.status);
        const summary = run.summary;
        const metrics = [
          [t('Максимальное напряжение'), summary?.max_stress_mpa, t('МПа')],
          [t('Допустимое напряжение'), summary?.limit_stress_mpa, t('МПа')],
          [t('Максимальное перемещение'), summary?.max_displacement_mm, t('мм')],
          [t('Масса'), summary?.total_mass_kg, t('кг')],
        ] as const;
        return (
          <li key={run.id} className="mb-4 w-full overflow-hidden rounded-2xl bg-panel p-4 text-sm text-ink ring-1 ring-line/70" aria-label={`FEM CAD v${run.version}`}>
            <div className="-mx-4 -mt-4 mb-2 flex flex-wrap items-center justify-between gap-2 bg-panel-2 px-4 py-3">
              <h3 className="flex items-center gap-2 text-[15px] font-medium text-ink"><RefreshCcw className="h-[18px] w-[18px]" strokeWidth={1.7} />FEM · CAD v{run.version}</h3>
              <span role="status" className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${run.status === 'ok' ? 'bg-success-soft text-success ring-1 ring-success/30' : 'bg-card text-ink-2 ring-1 ring-line'}`}>{statusLabels[run.status] ? t(statusLabels[run.status]) : run.status}</span>
            </div>
            <p className="mt-1 text-xs text-muted">{new Date(run.created_at).toLocaleString(getLocale())}</p>
            {run.pre_fem && <div className="mt-3 rounded-lg border border-line p-2 text-xs">
              <p>{t('Перед FEM исправлена геометрия: исходная CAD v{source} → расчёт по CAD v{version}.', { source: run.pre_fem.source_version, version: run.version })}</p>
              {run.pre_fem.json_changes.map((change, index) => <p key={index} className="mt-1">{change}</p>)}
            </div>}
            {pending && <FemProgressBlock progress={run.progress ?? { step: 0, total: 0, label: t(statusLabels[run.status] ?? run.status), eta_note: null }} />}
            {summary && <FemVerdict summary={summary} />}
            {summary?.text && <p className="mt-2 whitespace-pre-wrap">{summary.text}</p>}
            <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {metrics.filter(([, value]) => value != null).map(([label, value, unit]) => (
                <div key={label}><dt className="text-xs text-muted">{label}</dt><dd>{value?.toLocaleString(getLocale(), { maximumFractionDigits: 3 })} {unit}</dd></div>
              ))}
            </dl>
            {(run.json_changes?.length ?? 0) > 0 && <div className="mt-3"><h4 className="font-medium">{t('Рекомендованные изменения')}</h4><ul className="mt-1 list-disc space-y-1 pl-5">{run.json_changes?.map((text, index) => <li key={index}>{text}</li>)}</ul></div>}
            {(run.issues?.length ?? 0) > 0 && <details className="mt-3"><summary className="cursor-pointer">{t('Замечания к геометрии ({count})', { count: run.issues?.length ?? 0 })}</summary><ul className="mt-2 space-y-2 break-words">{run.issues?.map((issue, index) => <li key={index}>{detailText(issue)}</li>)}</ul></details>}
            {run.issues_note && <p className="mt-2 text-xs text-muted">{run.issues_note}</p>}
            {(run.clamped?.length ?? 0) > 0 && <details className="mt-3"><summary className="cursor-pointer">{t('Ограничения изменений')}</summary><ul className="mt-2 space-y-2 break-words">{run.clamped?.map((item, index) => <li key={index}>{detailText(item)}</li>)}</ul></details>}
            {run.notes?.map((note, index) => <p key={index} className="mt-2 text-xs text-muted">{note}</p>)}
            {run.error && <p role="alert" className="mt-3 text-danger">{run.error}</p>}
            {fem.errors[run.id] && <p role="alert" className="mt-3 text-warning">{fem.errors[run.id]}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {pending && <button type="button" onClick={() => void fem.cancel(run)} disabled={fem.cancellingIds.includes(run.id)} className={buttonClass}>{fem.cancellingIds.includes(run.id) ? t('Отмена запрошена…') : t('Отменить FEM')}</button>}
                            {canReviseFem(run) && <AccessSlot ui="plan" feature="revise"><button type="button" onClick={() => void fem.revise(run)} disabled={fem.actionsDisabled || fem.revisedIds.includes(run.id)} className={`${buttonClass} !bg-accent-strong !text-white !ring-0 enabled:hover:!bg-accent-strong-hover enabled:active:!bg-accent-strong-active`}>
                {fem.revisedIds.includes(run.id) ? t('Пересборка запущена') : fem.revising ? t('Запуск пересборки…') : t('Пересобрать по рекомендациям')}
              </button></AccessSlot>}
              {Object.entries(run.files ?? {}).filter(([, url]) => Boolean(url)).map(([format]) => (
                <button key={format} type="button" onClick={() => void fem.download(run, format)} disabled={fem.downloading === `${run.id}:${format}`} className={buttonClass}>
                  {fem.downloading === `${run.id}:${format}` ? t('Скачивание…') : format === 'report' ? t('Скачать отчёт') : t('Скачать {format}', { format })}
                </button>
              ))}
            </div>
          </li>
        );
      })}
    </>
  );
}
