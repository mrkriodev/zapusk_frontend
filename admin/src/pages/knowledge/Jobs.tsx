import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { fmtDateTime } from "../../format";
import { isLive, JOB_KIND, JOB_STATUS, personLabel, STAGES, useJobPoll, type KJob, type KJobKind, type KJobStatus, type Page } from "../../knowledge";
import { selectCls } from "../../components/selectCls";
import { Button, Card, Empty, ErrorBox, Modal, PageHeader, Spinner, Table, td } from "../../components/ui";
import { JobStatusBadge, KnowledgeTabs, ProgressBar } from "./common";
import JobPanel from "./JobPanel";

const stageLabel = (j: KJob) => (j.status === "done" ? "Готово" : STAGES.find((s) => s.id === j.stage)?.label ?? "—");

export function JobModal({ job: initial, onClose, onChanged }: { job: KJob; onClose: () => void; onChanged: () => void }) {
  const [id, setId] = useState(initial.id);
  const { job, setJob } = useJobPoll(id, initial);
  useEffect(() => {
    if (job && !isLive(job)) onChanged();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.status]);
  return (
    <Modal wide title={`${JOB_KIND[initial.kind] ?? initial.kind}${initial.source_title ? ` · ${initial.source_title}` : ""}`} onClose={onClose} footer={<Button onClick={onClose}>Закрыть</Button>}>
      <JobPanel
        job={job}
        showSourceLink
        onChange={(j) => {
          setJob(j);
          setId(j.id);
          onChanged();
        }}
      />
    </Modal>
  );
}

export default function Jobs() {
  const [qs, set] = useQueryState(["status", "kind"] as const);
  const path = buildPath("/admin/knowledge/jobs", { status: qs.status || undefined, kind: qs.kind || undefined });
  const { data, error, loading, reload } = useApi<Page<KJob>>(path);
  const [open, setOpen] = useState<KJob | null>(null);
  const items = data?.items ?? [];
  const anyLive = items.some(isLive);
  useEffect(() => {
    if (!anyLive) return;
    const t = setInterval(() => document.visibilityState === "visible" && reload(), 5000);
    return () => clearInterval(t);
  }, [anyLive, reload]);

  return (
    <>
      <PageHeader
        title="Ядро знаний"
        subtitle="Задания обработки: загрузка, повторная индексация, отключение, оценка и инвентаризация"
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <KnowledgeTabs />
      <div className="mb-4 flex flex-wrap gap-2">
        <select aria-label="Статус" className={`${selectCls} w-full sm:w-auto`} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">Все статусы</option>
          {(Object.keys(JOB_STATUS) as KJobStatus[]).map((k) => (
            <option key={k} value={k}>
              {JOB_STATUS[k][0]}
            </option>
          ))}
        </select>
        <select aria-label="Тип" className={`${selectCls} w-full sm:w-auto`} value={qs.kind} onChange={(e) => set({ kind: e.target.value })}>
          <option value="">Все типы</option>
          {(Object.keys(JOB_KIND) as KJobKind[]).map((k) => (
            <option key={k} value={k}>
              {JOB_KIND[k]}
            </option>
          ))}
        </select>
      </div>
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : items.length === 0 ? (
        <Empty>Заданий нет</Empty>
      ) : (
        <Card bodyClassName="p-0">
          <div className="hidden md:block">
            <Table head={["Задание", "Источник", "Статус", "Стадия и прогресс", "Попытка", "Запустил", "Создано"]} minWidth={980}>
              {items.map((j) => (
                <tr key={j.id} className="cursor-pointer hover:bg-panel" onClick={() => setOpen(j)}>
                  <td className={`${td} whitespace-nowrap`}>{JOB_KIND[j.kind] ?? j.kind}</td>
                  <td className={`${td} max-w-[300px]`}>
                    {j.source_id ? (
                      <Link to={`/knowledge/sources/${j.source_id}`} onClick={(e) => e.stopPropagation()} className="break-words text-ink hover:text-accent-text">
                        {j.source_title ?? "Источник"}
                      </Link>
                    ) : (
                      <span className="text-muted">Всё ядро</span>
                    )}
                    {j.status === "failed" && j.error && <div className="mt-0.5 line-clamp-2 break-words text-xs text-danger" title={j.error}>{j.error}</div>}
                  </td>
                  <td className={td}>
                    <JobStatusBadge status={j.status} />
                  </td>
                  <td className={`${td} w-[200px]`}>
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="text-ink-2">{stageLabel(j)}</span>
                      <span className="tabular text-muted">{Math.floor(j.progress)} %</span>
                    </div>
                    <div className="mt-1">
                      <ProgressBar value={j.progress} tone={j.status === "failed" ? "danger" : j.status === "done" ? "success" : j.status === "cancelled" ? "warning" : "accent"} label={`Прогресс ${Math.floor(j.progress)} %`} />
                    </div>
                  </td>
                  <td className={`${td} tabular`}>{j.attempts ?? 1}</td>
                  <td className={`${td} max-w-[180px] break-words text-ink-2`}>{personLabel(j.created_by)}</td>
                  <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.created_at)}</td>
                </tr>
              ))}
            </Table>
          </div>
          <ul className="divide-y divide-line md:hidden">
            {items.map((j) => (
              <li key={j.id}>
                <button type="button" onClick={() => setOpen(j)} className="block w-full px-4 py-3 text-left hover:bg-panel">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink">{JOB_KIND[j.kind] ?? j.kind}</span>
                    <JobStatusBadge status={j.status} />
                  </div>
                  <div className="mt-0.5 break-words text-sm text-ink-2">{j.source_title ?? "Всё ядро"}</div>
                  <div className="mt-1.5">
                    <ProgressBar value={j.progress} tone={j.status === "failed" ? "danger" : j.status === "done" ? "success" : "accent"} label={`Прогресс ${Math.floor(j.progress)} %`} />
                  </div>
                  <div className="tabular mt-1 text-xs text-muted">
                    {stageLabel(j)} · {Math.floor(j.progress)} % · {fmtDateTime(j.created_at)}
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {open && <JobModal job={open} onClose={() => setOpen(null)} onChanged={reload} />}
    </>
  );
}
