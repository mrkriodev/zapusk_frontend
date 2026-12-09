import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useApi } from "../../../useApi";
import { fmtDateTime, fmtNum } from "../../../format";
import { RUN_STATUS, TRIGGER, runDuration, runnerErrorText, skippedLabel, type RunOut, type RunnerDetail } from "../../../runners";
import { useQueryState } from "../../../useQueryState";
import { selectCls } from "../../../components/selectCls";
import { FilterSearch } from "../common";
import Crumbs from "../../../components/Crumbs";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../../components/ui";
import { runCollect } from "../../../collect";
import { CollectSection } from "../../knowledge/Collect";
import { NoticeBar, RunButton, RunLine, RunStatusBadge, RunnerSummary, type Notice } from "./parts";

const norm = (s: string) => s.toLocaleLowerCase("ru-RU").replace(/ё/g, "е");
const runText = (r: RunOut) => norm([r.summary, r.error?.message, r.error?.code, skippedLabel(r.skipped_reason), TRIGGER[r.trigger]].filter(Boolean).join(" "));

/** /agents/runners/:key — сводка исполнителя и последние 20 запусков; фильтры и поиск — по загруженным запускам, без запросов */
export default function RunnerCard() {
  const { key = "" } = useParams();
  const { data: r, error, loading, reload } = useApi<RunnerDetail>(`/admin/agents/${encodeURIComponent(key)}/runner`);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [qs, set] = useQueryState(["status", "trigger", "q", "collect"] as const);
  // T201: «Сбор» аналитика ядра — из details.collect; по умолчанию последний запуск с разделом
  const collectRuns = useMemo(() => (r?.runs ?? []).filter((x) => runCollect(x)), [r]);
  const collectRun = collectRuns.find((x) => x.id === qs.collect) ?? collectRuns[0];
  // #185: полный раздел — только у последнего запуска; у прошлых сводка (summary_only), подробности — по ?run_id=
  const brief = collectRun ? runCollect(collectRun) : null;
  const full = useApi<RunnerDetail>(brief?.summary_only ? `/admin/agents/${encodeURIComponent(key)}/runner?run_id=${encodeURIComponent(collectRun!.id)}` : null);
  const fullRun = full.data?.runs.find((x) => x.id === collectRun?.id);
  const fullCollect = fullRun && !runCollect(fullRun)?.summary_only ? runCollect(fullRun) : null;
  const collect = fullCollect ?? brief;
  const collectNote = !brief?.summary_only || fullCollect ? null : full.error ? (
    <span role="alert" className="text-danger">
      {"code" in full.error && full.error.code === "run_not_found" ? "Подробностей нет: запуск уже не входит в последние 20" : `Не удалось загрузить подробности: ${runnerErrorText(full.error)}`}
      {!("code" in full.error && full.error.code === "run_not_found") && <Button size="sm" className="ml-2" onClick={full.reload}>Повторить</Button>}
    </span>
  ) : (
    <span className="inline-flex items-center gap-2"><RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden /> Сводка запуска; загружаем подробности…</span>
  );
  const runs = useMemo(() => {
    const q = norm(qs.q.trim());
    return (r?.runs ?? []).filter((x) => (!qs.status || x.status === qs.status) && (!qs.trigger || x.trigger === qs.trigger) && (!q || runText(x).includes(q)));
  }, [r, qs.status, qs.trigger, qs.q]);
  const filtered = !!(qs.status || qs.trigger || qs.q);
  const crumbs = <Crumbs items={[{ label: "Агенты", to: "/agents" }, { label: "Запуски", to: "/agents/runners" }, { label: r?.name ?? key }]} />;
  if (error && !r) return (<>{crumbs}<ErrorBox error={runnerErrorText(error)} onRetry={reload} /></>);
  if (!r) return loading ? <Spinner /> : null;
  return (
    <>
      {crumbs}
      <PageHeader
        title={r.name}
        subtitle="Исполнитель агента: состояние и последние 20 запусков"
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
        <Card title={filtered ? `Запуски: ${runs.length} из ${r.runs.length}` : `Последние запуски (${r.runs.length})`} bodyClassName="">
          {r.runs.length === 0 ? (
            <Empty>Запусков ещё не было{r.flag.enabled ? "" : ": флаг исполнителя выключен на сервере"}</Empty>
          ) : (
            <>
              <div className="grid gap-2 border-b border-line p-3 sm:grid-cols-[repeat(2,minmax(0,180px))_minmax(0,1fr)] sm:p-4">
                <select aria-label="Статус запуска" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
                  <option value="">Любой статус</option>
                  {Object.entries(RUN_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l} · {r.runs.filter((x) => x.status === k).length}</option>)}
                </select>
                <select aria-label="Как запущен" className={selectCls} value={qs.trigger} onChange={(e) => set({ trigger: e.target.value })}>
                  <option value="">Любой способ</option>
                  {Object.entries(TRIGGER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                </select>
                <FilterSearch label="Поиск по запускам" placeholder="Итог, ошибка, причина пропуска" value={qs.q} onChange={(v) => set({ q: v })} />
              </div>
              {runs.length === 0 ? (
                <div data-testid="runs-empty" className="px-4 py-10 text-center text-sm text-muted">
                  <p>Нет запусков по фильтру</p>
                  <Button size="sm" className="mt-3" onClick={() => set({ status: "", trigger: "", q: "" })}>Сбросить фильтры</Button>
                </div>
              ) : (
                <>
                  {/* телефон — списком, без горизонтальной прокрутки */}
                  <ul className="divide-y divide-line md:hidden" data-testid="runs-list">
                    {runs.map((run) => (
                      <li key={run.id} className="px-4 py-3">
                        <RunLine run={run} />
                        <div className="mt-1 text-xs text-muted tabular">действий {fmtNum(run.actions)} · ошибок {fmtNum(run.errors)}</div>
                      </li>
                    ))}
                  </ul>
                  <div className="hidden md:block" data-testid="runs-table">
                    <Table head={["Начало", "Статус", "Как", "Длительность", "Действий", "Ошибок", "Итог"]} minWidth={760}>
                      {runs.map((run) => (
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
            </>
          )}
        </Card>
      </div>
      {collectRun && (
        <div data-testid="runner-collect">
          <CollectSection
            c={collect}
            note={collectNote}
            title="Сбор источников"
            actions={
              collectRuns.length > 1 ? (
                <select aria-label="Запуск для раздела «Сбор»" className={`${selectCls} sm:w-64`} value={collectRun.id} onChange={(e) => set({ collect: e.target.value === collectRuns[0].id ? "" : e.target.value })}>
                  {collectRuns.map((x) => <option key={x.id} value={x.id}>Запуск {fmtDateTime(x.started_at)}</option>)}
                </select>
              ) : (
                <span className="text-xs text-muted">запуск {fmtDateTime(collectRun.started_at)}</span>
              )
            }
          />
        </div>
      )}
    </>
  );
}
