import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, RotateCcw, Square } from "lucide-react";
import { api, ApiError } from "../../api";
import { useSession } from "../../session";
import { fmtDateTime, fmtNum } from "../../format";
import { canRetryJob, flag, fmtPp, hasPipeline, isLive, JOB_KIND, logText, metric, ocrReason, pct, pctInt, ppTone, STAGES, type KJob } from "../../knowledge";
import { Button } from "../../components/ui";
import { JobStatusBadge, ProgressBar, StageTimeline } from "./common";

/** Ответ retry/cancel: {job} или само задание. */
const pickJob = (r: KJob | { job: KJob }) => ("job" in r && r.job ? r.job : (r as KJob));

export function NoveltyNote({ novelty, message, warn }: { novelty: number | null | undefined; message?: string | null; warn?: boolean }) {
  if (novelty == null) return null;
  return (warn ?? novelty < 0.15) ? (
    <p className="mt-1 flex items-start gap-1.5 text-sm text-warning">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span>
        Новое знание: {pct(novelty)} — {(message || "почти полностью повторяет имеющиеся источники").replace(/^./, (c) => c.toLowerCase())}
      </span>
    </p>
  ) : (
    <p className="mt-1 text-sm text-ink-2">Новое знание: {pct(novelty)}</p>
  );
}

export function JobResult({ job, ext }: { job: KJob; ext?: string | null }) {
  const r = job.result;
  if (job.status !== "done" || !r) return null;
  if (job.kind === "eval")
    return (
      <div className="rounded-xl border border-success/40 bg-success-soft px-4 py-3 text-sm">
        <div className="flex items-center gap-2 font-medium text-ink">
          <CheckCircle2 className="h-5 w-5 text-success" /> Оценка завершена
        </div>
        <p className="tabular mt-1 text-ink-2">
          hit@k: {metric(r.hit_at_k)} · MRR: {metric(r.mrr)}
        </p>
      </div>
    );
  if (job.kind === "inventory")
    return (
      <div className="rounded-xl border border-success/40 bg-success-soft px-4 py-3 text-sm">
        <div className="flex items-center gap-2 font-medium text-ink">
          <CheckCircle2 className="h-5 w-5 text-success" /> Инвентаризация завершена
        </div>
        <p className="tabular mt-1 text-ink-2">
          Источников: {fmtNum(r.sources)} · точек: {fmtNum(r.points)}
        </p>
      </div>
    );
  if (!hasPipeline(job)) return null;
  if (r.needs_ocr)
    return (
      <div className="flex items-start gap-2 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink-2">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
        <span>{ocrReason(job.message, ext)}. Файл сохранён, в поиске источник пока не участвует.</span>
      </div>
    );
  const dh = r.delta_hit_at_k != null ? r.delta_hit_at_k * 100 : null;
  const dm = r.delta_mrr != null ? r.delta_mrr * 100 : null;
  return (
    <div className="rounded-xl border border-success/40 bg-success-soft px-4 py-3">
      <div className="flex items-center gap-2 font-medium text-ink">
        <CheckCircle2 className="h-5 w-5 text-success" /> {job.kind === "reindex" ? "Источник переиндексирован" : "Источник добавлен в ядро"}
      </div>
      <dl className="mt-2 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-muted">Чанков</dt>
          <dd className="tabular font-semibold text-ink">{fmtNum(r.chunks_total)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Новое знание</dt>
          <dd className={`tabular font-semibold ${r.novelty != null && r.novelty < 0.15 ? "text-warning" : "text-ink"}`}>{pct(r.novelty)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">hit@k</dt>
          <dd className={`tabular font-semibold ${ppTone(dh)}`}>{fmtPp(dh)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">MRR</dt>
          <dd className={`tabular font-semibold ${ppTone(dm)}`}>{fmtPp(dm)}</dd>
        </div>
      </dl>
      {(!!r.ocr_pages || !!r.scan_pages_skipped) && (
        <p className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2" data-testid="job-ocr-pages">
          {!!r.ocr_pages && r.ocr_pages > 0 && <span>Распознано страниц: {fmtNum(r.ocr_pages)}</span>}
          {!!r.scan_pages_skipped && r.scan_pages_skipped > 0 && <span className="text-warning">Не распознано сканов: {fmtNum(r.scan_pages_skipped)}</span>}
        </p>
      )}
      {r.novelty != null && r.novelty < 0.15 && <NoveltyNote novelty={r.novelty} />}
    </div>
  );
}

/** Ход задания: шкала стадий, общий прогресс, ошибка с «Повторить», отмена, журнал. */
export default function JobPanel({
  job,
  onChange,
  uploadPct,
  uploadTotal,
  showSourceLink,
  ext,
}: {
  job: KJob | null;
  onChange?: (j: KJob) => void;
  uploadPct?: number | null;
  uploadTotal?: string;
  showSourceLink?: boolean;
  /** Расширение файла источника — чтобы у изображений была верная причина «нужно распознавание». */
  ext?: string | null;
}) {
  const { me } = useSession();
  const [busy, setBusy] = useState<"retry" | "cancel" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showLog, setShowLog] = useState(false);
  const mayAct = canRetryJob(me?.roles);
  const mayRetry = !!job && flag(job.can_retry, mayAct && (job.status === "failed" || job.status === "cancelled"));
  const mayCancel = !!job && flag(job.can_cancel, mayAct && isLive(job)) && !job.cancel_requested;

  async function act(kind: "retry" | "cancel") {
    if (!job) return;
    setBusy(kind);
    setErr(null);
    try {
      const r = await api<KJob | { job: KJob }>(`/admin/knowledge/jobs/${job.id}/${kind}`, { method: "POST" });
      onChange?.(pickJob(r));
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  // Пока задания нет, шкала показывает отправку файла браузером (0–100 %)
  const overall = job ? job.progress : (uploadPct ?? 0);
  const stageLabel = job?.stage && job.stage !== "done" && hasPipeline(job) ? STAGES.find((s) => s.id === job.stage)?.label : null;
  const tone = job?.status === "failed" ? "danger" : job?.status === "done" ? "success" : job?.status === "cancelled" ? "warning" : "accent";

  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            {job ? <JobStatusBadge status={job.status} /> : <span className="font-medium text-ink">Отправка файла</span>}
            {job && <span className="text-ink-2">{JOB_KIND[job.kind] ?? job.kind}</span>}
            {job && (job.attempts ?? 1) > 1 && <span className="text-muted">попытка {job.attempts}</span>}
            {stageLabel && isLive(job) && <span className="text-muted">· {stageLabel}</span>}
          </div>
          <span className="tabular text-sm font-semibold text-ink">{pctInt(overall)} %</span>
        </div>
        <ProgressBar value={overall} tone={tone} label={job ? "Общий прогресс" : "Отправка файла"} />
      </div>
      {hasPipeline(job) && <StageTimeline job={job} uploadPct={uploadPct} uploadTotal={uploadTotal} />}
      {job?.message && isLive(job) && <p className="break-words text-sm text-ink-2">{job.message}</p>}
      {job?.cancel_requested && isLive(job) && (
        <p className="text-sm text-warning">Отмена запрошена: обработчик остановится после текущего пакета и уберёт записанные точки.</p>
      )}

      {job?.status === "failed" && (
        <div role="alert" className="rounded-xl border border-danger/40 bg-danger-soft px-4 py-3">
          <div className="flex items-start gap-2 text-sm text-danger">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="min-w-0">
              <div className="font-medium">Обработка остановилась{stageLabel ? ` на стадии «${stageLabel}»` : ""}</div>
              <div className="mt-0.5 break-words text-ink-2">{job.error || job.message || "Причина не указана"}</div>
            </div>
          </div>
          {mayRetry && (
            <Button className="mt-3" variant="primary" size="sm" onClick={() => act("retry")} disabled={busy !== null}>
              <RotateCcw className="h-4 w-4" /> {busy === "retry" ? "Запускаем…" : "Повторить"}
            </Button>
          )}
        </div>
      )}
      {job?.status === "cancelled" && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-warning/40 bg-warning-soft px-4 py-3 text-sm text-ink-2">
          <span>Задание отменено{job.finished_at ? ` ${fmtDateTime(job.finished_at)}` : ""}</span>
          {mayRetry && (
            <Button size="sm" onClick={() => act("retry")} disabled={busy !== null}>
              <RotateCcw className="h-4 w-4" /> Запустить заново
            </Button>
          )}
        </div>
      )}
      {job && <JobResult job={job} ext={ext} />}

      <div className="flex flex-wrap items-center gap-2">
        {job && isLive(job) && mayCancel && (
          <Button size="sm" variant="danger" onClick={() => act("cancel")} disabled={busy !== null}>
            <Square className="h-3.5 w-3.5" /> {busy === "cancel" ? "Отменяем…" : "Отменить"}
          </Button>
        )}
        {job?.log && job.log.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setShowLog((v) => !v)} aria-expanded={showLog}>
            {showLog ? "Скрыть журнал" : `Журнал (${job.log.length})`}
          </Button>
        )}
        {showSourceLink && job?.source_id && (
          <Link to={`/knowledge/sources/${job.source_id}`} className="text-sm font-medium text-accent-text hover:underline">
            Карточка источника
          </Link>
        )}
        {job?.heartbeat_at && isLive(job) && <span className="text-xs text-muted">Сигнал обработчика: {fmtDateTime(job.heartbeat_at)}</span>}
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      {showLog && job?.log && (
        <pre className="thin-scroll max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-panel-2 p-3 font-mono text-xs text-ink-2">{job.log.map(logText).join("\n")}</pre>
      )}
    </div>
  );
}
