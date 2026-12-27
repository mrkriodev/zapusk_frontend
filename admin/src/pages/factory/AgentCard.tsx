import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ExternalLink, Lock, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { ApiError, api } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { canAccess } from "../../roles";
import { fmtDate, fmtDateTime, fmtNum } from "../../format";
import { AGENT_ACTION, AGENT_MODE, JOB_ERROR, JOB_KIND, JOB_STAGE, canPurgeAgent, canRetryAgentJob, fmtBytes, isWaitingJob, metric, normalizeCard, pct, type AgentJob } from "../../factoryAgents";
import BackLink from "../../components/BackLink";
import ReasonModal from "../../components/ReasonModal";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, StatusBadge, Table, td } from "../../components/ui";
import { OrgStatusBadge } from "./Orgs";
import { AgentStatusBadge } from "./Agents";

const SRC: [string, string, string?][] = [
  ["active", "Активны"],
  ["processing", "Обрабатываются", "text-accent"],
  ["queued", "В очереди"],
  ["failed", "Ошибка", "text-danger"],
  ["needs_ocr", "Нет текстового слоя", "text-warning"],
  ["disabled", "Отключены"],
];
const FACTS: [string, string, string?][] = [
  ["passport", "Из паспорта"],
  ["confirmed", "Подтверждены"],
  ["proposed", "Ждут подтверждения", "text-warning"],
  ["expired", "Срок истёк", "text-danger"],
  ["rejected", "Отклонены"],
  ["superseded", "Заменены"],
];

function Tile({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: "danger" | "warning" }) {
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-card px-4 py-3">
      <div className="text-xs text-muted sm:text-sm">{label}</div>
      <div className={`tabular mt-1 break-words text-lg font-semibold sm:text-xl ${tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink"}`}>{value}</div>
      {hint && <div className="mt-0.5 break-words text-xs text-muted">{hint}</div>}
    </div>
  );
}

function Breakdown({ rows, counts }: { rows: [string, string, string?][]; counts: Partial<Record<string, number>> }) {
  return (
    <dl className="divide-y divide-line">
      {rows.map(([k, label, cls]) => (
        <div key={k} className="flex items-center justify-between gap-3 py-2 text-sm">
          <dt className="min-w-0 text-ink-2">{label}</dt>
          <dd className={`tabular shrink-0 font-medium ${counts[k] ? (cls ?? "text-ink") : "text-subtle"}`}>{fmtNum(counts[k] ?? 0)}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function FactoryAgentCard() {
  const { orgId = "" } = useParams();
  const { me } = useSession();
  const { data: raw, error, loading, reload } = useApi<Parameters<typeof normalizeCard>[0]>(`/admin/factory/agents/${encodeURIComponent(orgId)}`);
  const data = useMemo(() => (raw ? normalizeCard(raw) : null), [raw]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [purge, setPurge] = useState(false);

  if (error && !data) return (<><BackLink to="/factory/agents" label="Агенты фабрикантов" /><ErrorBox error={error} onRetry={reload} /></>);
  if (!data) return loading ? <Spinner /> : null;
  const { item: a, jobs, actions, worker } = data;
  const canRetry = canRetryAgentJob(me?.roles);
  const canPurge = canPurgeAgent(me?.roles) && !!a.agent_id && a.status !== "purged" && a.status !== "purging";

  const retry = async (j: AgentJob) => {
    setBusy(j.id);
    setMsg(null);
    try {
      await api(`/admin/factory/agents/${encodeURIComponent(a.org_id)}/jobs/${encodeURIComponent(j.id)}/retry`, { method: "POST" });
      setMsg({ ok: true, text: "Задание поставлено в очередь заново — действие записано в журнал" });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : String(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        back={<BackLink to="/factory/agents" label="Агенты фабрикантов" />}
        title={a.org_name}
        subtitle={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <AgentStatusBadge status={a.status} />
            <Badge>{a.enabled ? AGENT_MODE[a.mode] : "Выключен"}</Badge>
            <OrgStatusBadge status={a.org_status} />
            <span className="tabular">ядро v{a.kb_version}</span>
            {a.updated_at && <span>Изменён {fmtDate(a.updated_at)}</span>}
          </span>
        }
        actions={
          <>
            {canAccess(me?.roles, "factory") && (
              <Link to={`/factory/${a.org_id}`} className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-medium text-ink-2 hover:bg-panel-2">
                <ExternalLink className="h-4 w-4" /> Карточка организации
              </Link>
            )}
            {canPurge && <Button variant="danger" onClick={() => setPurge(true)}><Trash2 className="h-4 w-4" /> Удалить данные</Button>}
            <Button onClick={reload} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить</Button>
          </>
        }
      />

      <div className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-panel px-4 py-3 text-sm text-ink-2">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
        <span className="min-w-0">Только метрики. Файлы, фрагменты текста, значения фактов (ставки, допуски) и тексты оценок закрыты: это коммерческая тайна фабриканта.</span>
      </div>
      {a.org_status === "closing" && a.data_purge_due_at && (
        <div className="mb-4 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-sm text-warning">Организация выходит из платформы: агент остановлен, данные будут удалены {fmtDate(a.data_purge_due_at)}.</div>
      )}
      {a.status === "purged" && (
        <div className="mb-4 rounded-xl border border-line bg-panel px-4 py-3 text-sm text-ink-2">Данные агента удалены{a.purged_at ? ` ${fmtDate(a.purged_at)}` : ""}: источники, факты и фрагменты стёрты, остался только журнал.</div>
      )}
      {msg && <div role="status" className={`mb-4 rounded-xl border px-4 py-3 text-sm ${msg.ok ? "border-success/30 bg-success-soft text-success" : "border-danger/30 bg-danger-soft text-danger"}`}>{msg.text}</div>}

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Полнота" value={pct(a.completeness)} hint="Данные для оценки заказа в паспорте и фактах" />
        <Tile label="Покрытие" value={pct(a.coverage)} hint="Доля тестовых заказов, по которым есть всё нужное" />
        <Tile label="Качество поиска" value={`${pct(a.hit_at_k)} · ${metric(a.mrr)}`} hint="hit@k · MRR по проверочным вопросам" />
        <Tile label="Фрагменты" value={fmtNum(a.chunks)} hint={`Коллекция фабриканта, ${fmtBytes(a.storage_bytes)}`} />
        <Tile label="Задания" value={`${fmtNum(a.jobs_queued)} в очереди`} hint={`Идёт: ${fmtNum(a.jobs_running)}`} />
        <Tile label="Ошибки за сутки" value={fmtNum(a.jobs_failed_24h)} tone={a.jobs_failed_24h ? "danger" : undefined} hint="Упавшие задания обработчика" />
        <Tile
          label="Обработчик"
          value={worker ? (worker.alive ? "Работает" : "Не отвечает") : "—"}
          tone={worker && !worker.alive ? "danger" : undefined}
          hint={worker?.heartbeat_at ? `Пульс ${fmtDateTime(worker.heartbeat_at)}` : undefined}
        />
        <Tile label="Метрики пересчитаны" value={a.metrics_at ? fmtDate(a.metrics_at) : "—"} hint={a.metrics_at ? fmtDateTime(a.metrics_at) : "Ещё не считались"} />
      </div>

      <div className="grid items-start gap-4 2xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-4">
          <Card title="Задания обработчика" actions={<span className="text-xs text-muted">Коды ошибок без текста документов</span>} bodyClassName="">
            {jobs.length === 0 ? (
              <Empty>Заданий пока не было</Empty>
            ) : (
              <Table head={["Задание", "Стадия", "Статус", "Ошибка", "Создано", ""]} minWidth={760}>
                {jobs.map((j) => {
                  const waiting = isWaitingJob(j);
                  return (
                    <tr key={j.id}>
                      <td className={td}>
                        <div className="font-medium">{j.kind_label || JOB_KIND[j.kind] || j.kind}</div>
                        <div className="font-mono text-[11px] text-muted">{j.id.slice(0, 8)}{j.attempts && j.attempts > 1 ? ` · попытка ${j.attempts}` : ""}</div>
                      </td>
                      <td className={`${td} whitespace-nowrap text-ink-2`}>{JOB_STAGE[j.stage] ?? j.stage}{j.status === "running" ? ` · ${Math.floor(j.progress)} %` : ""}</td>
                      <td className={td}>{waiting ? <Badge tone="warning">Ждёт хранилище поиска</Badge> : <StatusBadge status={j.status} />}</td>
                      <td className={`${td} max-w-[220px]`}>
                        {j.error_code ? (
                          <>
                            <div className={`text-sm ${waiting ? "text-warning" : "text-danger"}`}>{JOB_ERROR[j.error_code] ?? "Ошибка"}</div>
                            <div className="font-mono text-[11px] text-muted">{j.error_code}</div>
                          </>
                        ) : <span className="text-subtle">—</span>}
                      </td>
                      <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.created_at)}</td>
                      <td className={`${td} text-right`}>
                        {canRetry && j.status === "failed" && j.can_retry !== false && (
                          <Button size="sm" disabled={busy === j.id} onClick={() => retry(j)}><RotateCcw className="h-3.5 w-3.5" /> Повторить</Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </Table>
            )}
          </Card>
          <Card title="Журнал действий агента" actions={<span className="text-xs text-muted">Без содержимого</span>} bodyClassName="">
            {actions.length === 0 ? (
              <Empty>Действий пока не было</Empty>
            ) : (
              <Table head={["Когда", "Действие", "Режим", "Результат"]} minWidth={560}>
                {actions.map((x) => (
                  <tr key={x.id}>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(x.at)}</td>
                    <td className={td}>{x.action_label || AGENT_ACTION[x.action] || x.action}</td>
                    <td className={`${td} text-ink-2`}>{x.mode ? AGENT_MODE[x.mode] ?? x.mode : "—"}</td>
                    <td className={`${td} text-ink-2`}>{x.result || <span className="text-subtle">—</span>}</td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
        </div>
        <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-1">
          <Card title="Источники"><Breakdown rows={SRC} counts={a.sources} /></Card>
          <Card title="Факты"><Breakdown rows={FACTS} counts={a.facts} /></Card>
        </div>
      </div>

      {purge && (
        <ReasonModal
          title="Удалить данные агента?"
          description={`Источники, факты, фрагменты и файлы агента «${a.org_name}» будут удалены безвозвратно. Паспорт возможностей и документы организации останутся.`}
          confirmLabel="Удалить данные"
          danger
          minLength={3}
          onClose={() => setPurge(false)}
          onSubmit={async (reason) => {
            await api(`/admin/factory/agents/${encodeURIComponent(a.org_id)}/purge`, { method: "POST", body: { reason } });
            setPurge(false);
            setMsg({ ok: true, text: "Удаление данных поставлено в очередь — действие записано в журнал" });
            reload();
          }}
        />
      )}
    </>
  );
}
