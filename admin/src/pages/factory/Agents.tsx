import { useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, Bot, Cpu, Database, RefreshCw, Server } from "lucide-react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { fmtNum } from "../../format";
import { AGENT_MODE, AGENT_STATUS, fmtBytes, metric, normalizeItem, pct, sum, type AgentListItem, type AgentStatus } from "../../factoryAgents";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../components/ui";
import FactoryTabs from "./Tabs";
import { OrgStatusBadge } from "./Orgs";

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const [label, tone] = AGENT_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Сводка по списку: сервер отдельной сводки не даёт, считаем по строкам */
function SummaryCard({ items, total }: { items: AgentListItem[]; total: number }) {
  const active = items.filter((it) => it.enabled && it.status !== "purged" && it.status !== "purging").length;
  const queued = items.reduce((a, it) => a + it.jobs_queued, 0);
  const running = items.reduce((a, it) => a + it.jobs_running, 0);
  const failed = items.reduce((a, it) => a + it.jobs_failed_24h, 0);
  const withErr = items.filter((it) => it.jobs_failed_24h > 0).length;
  const disk = items.reduce((a, it) => a + it.storage_bytes, 0);
  const tiles: [typeof Cpu, string, string, string | null, string?][] = [
    [Bot, "Агенты", `${fmtNum(active)} включено`, `из ${fmtNum(total)}`],
    [Activity, "Задания", `${fmtNum(queued)} в очереди`, running ? `идёт: ${fmtNum(running)}` : "сейчас ничего не выполняется"],
    [Server, "Ошибки за сутки", fmtNum(failed), withErr ? `${fmtNum(withErr)} с ошибкой` : "у всех без ошибок", failed ? "text-danger" : undefined],
    [Database, "Место", fmtBytes(disk), `источников: ${fmtNum(items.reduce((a, it) => a + sum(it.sources), 0))} · фактов: ${fmtNum(items.reduce((a, it) => a + sum(it.facts), 0))}`],
  ];
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(([Icon, title, value, hint, cls]) => (
        <div key={title} className="min-w-0 rounded-2xl border border-line bg-card px-4 py-3">
          <div className="flex items-center gap-2 text-sm text-muted"><Icon className="h-4 w-4 shrink-0" strokeWidth={1.8} /><span className="min-w-0 break-words">{title}</span></div>
          <div className={`tabular mt-1 break-words text-lg font-semibold ${cls ?? "text-ink"}`}>{value}</div>
          {hint && <div className="mt-0.5 break-words text-xs text-muted">{hint}</div>}
        </div>
      ))}
    </div>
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
  const [qs, set] = useQueryState(["status", "q"] as const);
  const navigate = useNavigate();
  const path = buildPath("/admin/factory/agents", { status: qs.status || undefined, q: qs.q || undefined });
  const { data: raw, error, loading, reload } = useApi<{ items: Parameters<typeof normalizeItem>[0][]; total: number }>(path);
  const items = useMemo(() => (raw?.items ?? []).map(normalizeItem), [raw]);

  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, 30_000);
    return () => clearInterval(id);
  }, [reload]);

  return (
    <>
      <PageHeader
        title="Агенты фабрикантов"
        subtitle="Мониторинг персональных агентов по метрикам. Файлы, фрагменты текста, значения фактов и тексты оценок здесь не показываются."
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <FactoryTabs active="agents" />

      <div className="space-y-4">
        {raw && <SummaryCard items={items} total={raw.total} />}

        <Card bodyClassName="">
          <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
            <SearchInput value={qs.q} onChange={(q) => set({ q })} placeholder="Название организации" className="w-full sm:w-72" />
            <select aria-label="Статус агента" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">Все статусы</option>
              {(Object.keys(AGENT_STATUS) as AgentStatus[]).map((s) => <option key={s} value={s}>{AGENT_STATUS[s][0]}</option>)}
            </select>
          </div>
          {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
          {!raw && loading && <Spinner />}
          {raw && (
            items.length === 0 ? (
              <Empty>{qs.q || qs.status ? "Агентов с такими условиями нет" : "Ни один фабрикант пока не подключил агента"}</Empty>
            ) : (
              <Table head={["Организация", "Агент", "Ядро", "Источники", "Факты", "Качество", "Задания"]} minWidth={940}>
                {items.map((it) => (
                  <tr key={it.org_id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/factory/agents/${it.org_id}`)}>
                    <td className={`${td} max-w-[240px]`}>
                      <Link to={`/factory/agents/${it.org_id}`} onClick={(e) => e.stopPropagation()} className="block min-w-[12rem] break-words font-medium text-ink hover:text-accent">{it.org_name}</Link>
                      {it.org_status !== "approved" && <div className="mt-1"><OrgStatusBadge status={it.org_status} /></div>}
                    </td>
                    <td className={td}>
                      <div className="flex flex-col items-start gap-1">
                        <AgentStatusBadge status={it.status} />
                        <span className="text-xs text-muted">{it.enabled ? AGENT_MODE[it.mode] : "выключен"}</span>
                      </div>
                    </td>
                    <td className={`${td} tabular whitespace-nowrap`}>
                      <div>v{it.kb_version}</div>
                      <div className="text-xs text-muted">{fmtNum(it.chunks)} фрагм.</div>
                      <div className="text-xs text-muted">{fmtBytes(it.storage_bytes)}</div>
                    </td>
                    <td className={td}>
                      <Counts parts={[[it.sources.active ?? 0, "активн."], [(it.sources.processing ?? 0) + (it.sources.queued ?? 0), "в работе", "text-accent"], [it.sources.failed ?? 0, "с ошибкой", "text-danger"], [it.sources.needs_ocr ?? 0, "без текста", "text-warning"]]} />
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
                      <Counts parts={[[it.jobs_queued, "в очереди"], [it.jobs_running, "идёт", "text-accent"], [it.jobs_failed_24h, "с ошибкой за сутки", "text-danger"]]} />
                    </td>
                  </tr>
                ))}
              </Table>
            )
          )}
        </Card>
        <p className="text-xs text-muted">Оценки запросов и автоответы появятся вместе с запросами цен.</p>
      </div>
    </>
  );
}
