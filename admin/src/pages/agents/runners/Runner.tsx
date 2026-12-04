import { useState } from "react";
import { useParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useApi } from "../../../useApi";
import { fmtDateTime, fmtNum } from "../../../format";
import { TRIGGER, runDuration, runnerErrorText, skippedLabel, type RunnerDetail } from "../../../runners";
import Crumbs from "../../../components/Crumbs";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../../components/ui";
import { NoticeBar, RunButton, RunLine, RunStatusBadge, RunnerSummary, type Notice } from "./parts";

/** /agents/runners/:key — сводка исполнителя и последние 20 запусков */
export default function RunnerCard() {
  const { key = "" } = useParams();
  const { data: r, error, loading, reload } = useApi<RunnerDetail>(`/admin/agents/${encodeURIComponent(key)}/runner`);
  const [notice, setNotice] = useState<Notice | null>(null);
  const crumbs = <Crumbs items={[{ label: "Агенты", to: "/agents" }, { label: "Запуски", to: "/agents/runners" }, { label: r?.name ?? key }]} />;
  if (error && !r) return (<>{crumbs}<ErrorBox error={runnerErrorText(error)} onRetry={reload} /></>);
  if (!r) return loading ? <Spinner /> : null;
  return (
    <>
      {crumbs}
      <PageHeader
        title={r.name}
        subtitle={`Исполнитель агента ${r.agent_key}`}
        actions={
          <>
            <RunButton r={r} size="md" onDone={(text, tone) => { setNotice({ text, tone }); reload(); }} />
            <Button onClick={reload} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить</Button>
          </>
        }
      />
      <NoticeBar n={notice} />
      <div className="grid grid-cols-1 gap-4 2xl:grid-cols-[360px_minmax(0,1fr)] 2xl:items-start">
        <Card title="Состояние"><RunnerSummary r={r} /></Card>
        <Card title={`Последние запуски (${r.runs.length})`} bodyClassName="">
          {r.runs.length === 0 ? (
            <Empty>Запусков ещё не было</Empty>
          ) : (
            <>
              {/* телефон — списком, без горизонтальной прокрутки */}
              <ul className="divide-y divide-line md:hidden" data-testid="runs-list">
                {r.runs.map((run) => (
                  <li key={run.id} className="px-4 py-3">
                    <RunLine run={run} />
                    <div className="mt-1 text-xs text-muted tabular">действий {fmtNum(run.actions)} · ошибок {fmtNum(run.errors)}</div>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block" data-testid="runs-table">
                <Table head={["Начало", "Статус", "Как", "Длительность", "Действий", "Ошибок", "Итог"]} minWidth={760}>
                  {r.runs.map((run) => (
                    <tr key={run.id} className="hover:bg-panel">
                      <td className={`${td} tabular whitespace-nowrap`}>{fmtDateTime(run.started_at)}</td>
                      <td className={td}><RunStatusBadge status={run.status} /></td>
                      <td className={`${td} whitespace-nowrap text-ink-2`}>{TRIGGER[run.trigger] ?? run.trigger}</td>
                      <td className={`${td} tabular whitespace-nowrap`}>{runDuration(run) ?? "—"}</td>
                      <td className={`${td} tabular`}>{fmtNum(run.actions)}</td>
                      <td className={`${td} tabular ${run.errors ? "font-medium text-danger" : ""}`}>{fmtNum(run.errors)}</td>
                      <td className={`${td} min-w-[220px] break-words text-ink-2`}>
                        {run.error ? <span className="text-danger">{run.error.message}</span> : run.status === "skipped" ? `Пропущен: ${skippedLabel(run.skipped_reason) ?? "—"}` : run.summary ?? "—"}
                      </td>
                    </tr>
                  ))}
                </Table>
              </div>
            </>
          )}
        </Card>
      </div>
    </>
  );
}
