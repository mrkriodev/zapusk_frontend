import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, Cpu, Database, EyeOff, RefreshCw, Server } from "lucide-react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { fmtDateTime, fmtNum } from "../../format";
import { AGENT_MODE, AGENT_STATUS, JOB_ERROR, canSeeAgents, fmtBytes, metric, pct, sum, type AgentListItem, type AgentMode, type AgentStatus, type AgentsHealth, type HealthPart } from "../../factoryAgents";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";
import FactoryTabs from "./Tabs";

const LIMIT = 50;

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const [label, tone] = AGENT_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

function HealthTile({ icon: Icon, title, part, lines }: { icon: typeof Cpu; title: string; part: HealthPart | undefined; lines: (string | null | undefined)[] }) {
  const ok = part?.ok;
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-card px-4 py-3">
      <div className="flex items-center gap-2 text-sm text-muted">
        <Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} />
        <span className="min-w-0 flex-1 break-words">{title}</span>
        <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${ok === undefined ? "bg-subtle" : ok ? "bg-success" : "bg-danger"}`} />
      </div>
      <div className={`mt-1 text-lg font-semibold ${ok === false ? "text-danger" : "text-ink"}`}>{ok === undefined ? "—" : ok ? "Работает" : "Недоступен"}</div>
      <div className="mt-0.5 space-y-0.5 text-xs text-muted">
        {lines.filter(Boolean).map((l) => <p key={l} className="break-words">{l}</p>)}
        {part?.error_code && <p className="break-words text-danger">Код: {part.error_code}</p>}
      </div>
    </div>
  );
}

export function HealthCard({ health, error }: { health: AgentsHealth | undefined; error?: unknown }) {
  const h = health;
  return (
    <Card title={<span className="flex items-center gap-2"><Activity className="h-4 w-4 text-accent" /> Здоровье сервисов агента</span>} actions={h && <span className="text-xs text-muted">Проверено {fmtDateTime(h.checked_at)}</span>}>
      {error && !h ? (
        <p className="text-sm text-danger">Не удалось получить состояние сервисов.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <HealthTile
            icon={Cpu}
            title="Ollama, qwen3:4b"
            part={h?.ollama}
            lines={[h?.ollama.latency_ms != null ? `Ответ /api/tags: ${fmtNum(h.ollama.latency_ms)} мс` : null, h?.ollama.model_loaded === false ? "Модель не загружена" : h?.ollama.model_loaded ? "Модель загружена" : null]}
          />
          <HealthTile icon={Database} title="Qdrant" part={h?.qdrant} lines={[h?.qdrant.latency_ms != null ? `Ответ: ${fmtNum(h.qdrant.latency_ms)} мс` : null, h?.qdrant.collections != null ? `Коллекций фабрикантов: ${fmtNum(h.qdrant.collections)}` : null]} />
          <HealthTile
            icon={Server}
            title="Обработчик"
            part={h?.worker}
            lines={[h?.worker.heartbeat_at ? `Пульс ${fmtDateTime(h.worker.heartbeat_at)}` : null, h?.worker.queued != null ? `В очереди: ${fmtNum(h.worker.queued)} · идёт: ${fmtNum(h.worker.running ?? 0)}` : null]}
          />
          <div className="min-w-0 rounded-2xl border border-line bg-card px-4 py-3">
            <div className="text-sm text-muted">Всего</div>
            <div className="mt-1 text-lg font-semibold text-ink">{h?.totals ? `${fmtNum(h.totals.agents_active)} активных` : "—"}</div>
            <div className="mt-0.5 space-y-0.5 text-xs text-muted">
              {h?.totals && <p className={h.totals.jobs_failed_24h ? "text-danger" : ""}>Ошибок заданий за сутки: {fmtNum(h.totals.jobs_failed_24h)}</p>}
              {h?.totals && <p>Диск: {fmtBytes(h.totals.storage_bytes)}{h.totals.total_quota_bytes ? ` из ${fmtBytes(h.totals.total_quota_bytes)}` : ""}</p>}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}

function Counts({ parts }: { parts: [number, string, string?][] }) {
  const shown = parts.filter(([n], i) => n > 0 || i === 0);
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-xs">
      {shown.map(([n, label, cls]) => (
        <span key={label} className={`whitespace-nowrap ${cls ?? "text-ink-2"}`}><span className="tabular font-medium">{fmtNum(n)}</span> {label}</span>
      ))}
    </div>
  );
}

export default function FactoryAgents() {
  const { me } = useSession();
  const full = canSeeAgents(me?.roles);
  const [qs, set] = useQueryState(["status", "mode", "q", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const navigate = useNavigate();
  const path = buildPath("/admin/factory/agents", { status: qs.status || undefined, mode: qs.mode || undefined, q: qs.q || undefined, limit: LIMIT, offset });
  const { data, error, loading, reload } = useApi<{ items: AgentListItem[]; total: number }>(full ? path : null);
  const health = useApi<AgentsHealth>("/admin/factory/agents/health");

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        if (full) reload();
        health.reload();
      }
    }, 30_000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, full]);

  return (
    <>
      <PageHeader
        title="Агенты фабрикантов"
        subtitle="Мониторинг персональных агентов по метрикам. Файлы, фрагменты текста, значения фактов и тексты оценок здесь не показываются."
        actions={
          <Button onClick={() => { if (full) reload(); health.reload(); }} disabled={loading || health.loading}>
            <RefreshCw className={`h-4 w-4 ${loading || health.loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <FactoryTabs active="agents" />

      <div className="space-y-4">
        <HealthCard health={health.data} error={health.error} />

        {full && (
          <Card bodyClassName="">
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
              <SearchInput value={qs.q} onChange={(q) => set({ q })} placeholder="Название или ИНН" className="w-full sm:w-72" />
              <select aria-label="Статус агента" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
                <option value="">Все статусы</option>
                {(Object.keys(AGENT_STATUS) as AgentStatus[]).map((s) => <option key={s} value={s}>{AGENT_STATUS[s][0]}</option>)}
              </select>
              <select aria-label="Режим" className={selectCls} value={qs.mode} onChange={(e) => set({ mode: e.target.value })}>
                <option value="">Любой режим</option>
                {(Object.keys(AGENT_MODE) as AgentMode[]).map((m) => <option key={m} value={m}>{AGENT_MODE[m]}</option>)}
              </select>
            </div>
            {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
            {!data && loading && <Spinner />}
            {data && (
              <>
                {data.items.length === 0 ? (
                  <Empty>{qs.q || qs.status || qs.mode ? "Агентов с такими условиями нет" : "Ни один фабрикант пока не подключил агента"}</Empty>
                ) : (
                  <Table head={["Организация", "Агент", "Ядро", "Источники", "Факты", "Качество", "Задания"]} minWidth={940}>
                    {data.items.map((it) => (
                      <tr key={it.org_id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/factory/agents/${it.org_id}`)}>
                        <td className={`${td} max-w-[240px]`}>
                          <Link to={`/factory/agents/${it.org_id}`} onClick={(e) => e.stopPropagation()} className="block min-w-[12rem] break-words font-medium text-ink hover:text-accent">{it.org_name}</Link>
                          {it.org_inn && <div className="tabular mt-0.5 text-xs text-muted">ИНН {it.org_inn}</div>}
                        </td>
                        <td className={td}>
                          <div className="flex flex-col items-start gap-1">
                            <AgentStatusBadge status={it.status} />
                            <span className="text-xs text-muted">{AGENT_MODE[it.mode]}</span>
                          </div>
                        </td>
                        <td className={`${td} tabular whitespace-nowrap`}>
                          <div>v{it.kb_version}</div>
                          <div className="text-xs text-muted">{fmtNum(it.chunks)} фрагм.</div>
                          <div className="text-xs text-muted" title={`из ${fmtBytes(it.quota_bytes)}`}>{fmtBytes(it.storage_bytes)}</div>
                        </td>
                        <td className={td}>
                          <Counts parts={[[it.sources.active ?? 0, "активн."], [(it.sources.processing ?? 0) + (it.sources.queued ?? 0), "в работе", "text-accent"], [it.sources.failed ?? 0, "ошибок", "text-danger"], [it.sources.needs_ocr ?? 0, "без текста", "text-warning"]]} />
                        </td>
                        <td className={td}>
                          <Counts parts={[[(it.facts.confirmed ?? 0) + (it.facts.passport ?? 0), "подтв."], [it.facts.proposed ?? 0, "ждут", "text-warning"], [it.facts.expired ?? 0, "истекли", "text-danger"]]} />
                        </td>
                        <td className={`${td} tabular whitespace-nowrap text-xs`}>
                          <div><span className="text-muted">полнота</span> <span className="text-sm font-medium text-ink">{pct(it.completeness)}</span></div>
                          <div><span className="text-muted">покрытие</span> <span className="text-sm font-medium text-ink">{pct(it.coverage)}</span></div>
                          <div className="text-ink-2"><span className="text-muted">hit@k</span> {pct(it.hit_at_k)} · <span className="text-muted">MRR</span> {metric(it.mrr)}</div>
                        </td>
                        <td className={td}>
                          <Counts parts={[[it.jobs_queued, "в очереди"], [it.jobs_failed_24h, "с ошибкой за сутки", "text-danger"]]} />
                          {it.last_error_code && <div className="mt-0.5 max-w-[11rem] text-xs text-danger" title={it.last_error_code}>{JOB_ERROR[it.last_error_code] ?? it.last_error_code}</div>}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
                <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
              </>
            )}
          </Card>
        )}
        {!full && (
          <p className="flex items-center gap-2 text-sm text-muted"><EyeOff className="h-4 w-4" />Инженер ядра видит только здоровье сервисов. Список агентов — у менеджера Фабрики, технолога и суперадминистратора.</p>
        )}
        {full && data && (
          <p className="text-xs text-muted">
            Источников всего: {fmtNum(data.items.reduce((a, it) => a + sum(it.sources), 0))} · фактов: {fmtNum(data.items.reduce((a, it) => a + sum(it.facts), 0))}. Оценки запросов и автоответы появятся вместе с запросами цен.
          </p>
        )}
      </div>
    </>
  );
}
