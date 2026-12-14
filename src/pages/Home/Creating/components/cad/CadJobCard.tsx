import { LoaderCircle } from 'lucide-react';
import type { Job } from '../../../../../types/apiTypes/JobTypes';
import { formatElapsed, type JobPercent } from './useJobPercent';
import { t } from '../../../../../i18n/i18n';

export default function CadJobCard({ job, percent, paused, slow = false, error, reading, onRetry }: {
  job?: Job; percent: JobPercent | null; paused: boolean;
  /** T218: генерация идёт дольше обычного — статус читаем раз в 20 с, можно проверить сразу */
  slow?: boolean;
  error?: string; reading: boolean; onRetry: () => void;
}) {
  const progress = job?.progress;
  const title = paused ? t('Нужно обновить результат CAD') : job?.status === 'queued' ? t('CAD: в очереди') : t('CAD: построение модели');
  const percentText = percent ? `${percent.estimated && percent.value > 0 ? '≈' : ''}${percent.value}%` : null;

  return <li className="mb-4 w-full rounded-2xl bg-panel p-4 text-sm text-ink ring-1 ring-line/70" aria-label={t('CAD-задача')}>
    <div className="flex items-center justify-between gap-3">
      <h3 className="flex items-center gap-2 text-[15px] font-medium">{!paused && <LoaderCircle className="h-[18px] w-[18px] animate-spin text-accent" strokeWidth={1.8} />}{title}</h3>
      {!paused && percentText && <span aria-live="polite" className="shrink-0 text-[20px] font-medium tabular-nums tracking-tight text-accent-text">{percentText}</span>}
    </div>
    {!paused && percent && <progress aria-label={t('Прогресс генерации модели')} value={percent.value} max={100} className="mt-3 h-1.5 w-full overflow-hidden rounded-full accent-[#1493ff] [&::-webkit-progress-bar]:bg-line [&::-webkit-progress-value]:bg-accent [&::-webkit-progress-value]:transition-all [&::-moz-progress-bar]:bg-accent" />}
    {!paused && progress?.label && <p role="status" className="mt-2">{progress.label}</p>}
    {!paused && percent && <p className="mt-2 text-xs text-muted">
      {progress ? t('Шаг {step} / {total}', { step: progress.step, total: progress.total }) : job?.status === 'queued' ? t('Ожидаем начала генерации') : t('Оценка по времени')}
      {` · ${t('прошло {time}', { time: formatElapsed(percent.elapsedSec) })}`}
    </p>}
    {!paused && slow && <div data-job-slow className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-panel-2 px-3 py-2 text-xs text-ink-2 ring-1 ring-line/70">
      <p>{t('Генерация идёт дольше обычного. Результат появится здесь — проверяем раз в 20 с.')}</p>
      <button type="button" disabled={reading} onClick={onRetry} className="shrink-0 rounded-full border border-line bg-card px-3 py-1 font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-40">{reading ? t('Обновляем…') : t('Проверить результат')}</button>
    </div>}
    {error && <p role="alert" className="mt-2 text-danger">{error}</p>}
    {paused && <button type="button" disabled={reading} onClick={onRetry} className="mt-3 rounded-full bg-card border border-line px-4 py-2 disabled:opacity-40">{reading ? t('Обновляем…') : t('Повторить чтение CAD-задачи')}</button>}
  </li>;
}
