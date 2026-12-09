import { Link } from "react-router-dom";
import { ExternalLink, RefreshCw } from "lucide-react";
import { useApi } from "../../../useApi";
import { fmtDate, fmtDateTime, fmtNum } from "../../../format";
import { PRIORITY, REPORT_AGENT, runnerErrorText, safeHref, type ReportOut, type ReportPriority } from "../../../runners";
import Crumbs from "../../../components/Crumbs";
import { KnowledgeTabs } from "../../knowledge/common";
import { CollectSection } from "../../knowledge/Collect";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Spinner } from "../../../components/ui";

const ORDER: Record<ReportPriority, number> = { high: 0, medium: 1, low: 2 };

/** /agents/runners/knowledge_analyst/report — последний отчёт аналитика «что добавить в ядро знаний» */
/** from="knowledge" — /knowledge/report (вкладка «Ядро знаний») для инженера ядра и трейнера: без ссылок в раздел «Агенты» */
export default function AnalystReport({ from = "agents" }: { from?: "agents" | "knowledge" }) {
  const { data: rep, error, loading, reload } = useApi<ReportOut>(`/admin/agents/${REPORT_AGENT}/reports/latest`);
  const kb = from === "knowledge";
  const crumbs = kb ? null : <Crumbs items={[{ label: "Агенты", to: "/agents" }, { label: "Запуски", to: "/agents/runners" }, { label: "Аналитик ядра знаний", to: `/agents/runners/${REPORT_AGENT}` }, { label: "Отчёт" }]} />;
  const header = (
    <>
      <PageHeader
        title="Отчёт «что добавить»"
        subtitle="Темы, по которым ядру знаний не хватает источников: аналитик готовит, решает человек"
        actions={<Button onClick={reload} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить</Button>}
      />
      {kb && <KnowledgeTabs />}
    </>
  );
  if (error && !rep) {
    const none = "code" in error && error.code === "report_not_found";
    return (<>{crumbs}{header}{none ? <Card><Empty>{runnerErrorText(error)}</Empty></Card> : <ErrorBox error={runnerErrorText(error)} onRetry={reload} />}</>);
  }
  if (!rep) return loading ? <Spinner /> : null;
  const items = [...rep.items].sort((a, b) => ORDER[a.priority] - ORDER[b.priority] || b.count - a.count);
  return (
    <>
      {crumbs}
      {header}
      <div data-testid="report-meta" className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
        <Badge tone={rep.status === "reviewed" ? "success" : "warning"}>{rep.status === "reviewed" ? "Просмотрен" : "Черновик — ждёт решения"}</Badge>
        <span>Период: <span className="tabular text-ink">{fmtDate(rep.period_from)} — {fmtDate(rep.period_to)}</span></span>
        <span>Вопросов: <span className="tabular text-ink">{fmtNum(rep.questions_total)}</span></span>
        <span>Без ответа: <span className="tabular text-ink">{fmtNum(rep.unanswered)}</span></span>
        <span>Отчёт от <span className="tabular">{fmtDateTime(rep.created_at)}</span></span>
      </div>
      {(rep.sources_missing?.length > 0 || Object.keys(rep.unanswered_by_domain ?? {}).length > 0) && (
        <div className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {Object.keys(rep.unanswered_by_domain ?? {}).length > 0 && (
            <Card title="Без ответа по доменам" bodyClassName="">
              <ul data-testid="report-domains" className="divide-y divide-line">
                {Object.entries(rep.unanswered_by_domain).sort((a, b) => b[1].empty - a[1].empty).map(([d, v]) => (
                  <li key={d} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                    <span className="min-w-0 flex-1 break-words text-ink">{d}</span>
                    <span className="tabular text-muted"><span className={v.empty ? "font-medium text-danger" : "text-ink"}>{fmtNum(v.empty)}</span> из {fmtNum(v.total)}</span>
                    <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-panel-2" aria-hidden="true">
                      <span className="block h-full rounded-full bg-danger" style={{ width: `${v.total ? Math.round((v.empty / v.total) * 100) : 0}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {rep.sources_missing?.length > 0 && (
            <Card title={`Источники, которые не находят себя (${rep.sources_missing.length})`} bodyClassName="">
              <ul data-testid="report-sources-missing" className="divide-y divide-line">
                {rep.sources_missing.map((m) => (
                  <li key={m.source_id} className="flex items-start gap-3 px-4 py-2.5 text-sm">
                    <Link to={`/knowledge/sources/${encodeURIComponent(m.source_id)}`} className="min-w-0 flex-1 break-words text-accent-text hover:underline">{m.title}</Link>
                    <span className="tabular shrink-0 text-muted">не найден в <span className="font-medium text-danger">{fmtNum(m.probes_missed)}</span> из {fmtNum(m.probes_total)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
      <h2 className="mb-2 text-[15px] font-semibold text-ink">Что добавить ({items.length})</h2>
      {items.length === 0 ? (
        <Card><Empty>Пробелов не найдено: на все вопросы за период нашлись источники</Empty></Card>
      ) : (
        <ol className="space-y-3" aria-label="Что добавить">
          {items.map((it, i) => {
            const [label, tone] = PRIORITY[it.priority] ?? [it.priority, "neutral" as const];
            return (
              <li key={`${it.topic}-${i}`} data-testid="report-item" className="min-w-0 rounded-2xl border border-line bg-card p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="min-w-0 flex-1 basis-60 break-words text-[15px] font-semibold text-ink">{it.topic}</h3>
                  <Badge tone={tone}>{label}</Badge>
                  <span className="tabular text-sm text-muted">{fmtNum(it.count)} вопр.</span>
                </div>
                <p className="mt-1.5 break-words text-sm text-ink-2">{it.reason}</p>
                {it.examples.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted">Примеры вопросов</div>
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink-2">
                      {it.examples.map((q) => <li key={q} className="break-words">{q}</li>)}
                    </ul>
                  </div>
                )}
                {it.suggested_sources.length > 0 && (
                  <div className="mt-3">
                    <div className="text-xs font-medium uppercase tracking-wide text-muted">Предлагаемые источники</div>
                    <ul className="mt-1 space-y-0.5 text-sm">
                      {it.suggested_sources.map((s) => {
                        const href = safeHref(s.url);
                        return (
                        <li key={s.title} className="break-words" data-testid="suggested-source">
                          {href ? (
                            <a href={href} target="_blank" rel="noreferrer noopener" className="inline-flex items-start gap-1 text-accent-text hover:underline">
                              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span className="[overflow-wrap:anywhere]">{s.title}</span>
                            </a>
                          ) : (
                            <span className="text-ink-2">
                              {s.title}
                              {s.url && <span className="ml-1 font-mono text-xs text-muted [overflow-wrap:anywhere]">{s.url}</span>}
                            </span>
                          )}
                        </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <CollectSection c={rep.collect} title="Сбор источников под пробелы" />
    </>
  );
}
