import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, CalendarClock, ChevronDown, FileText, RefreshCw } from "lucide-react";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { useQueryState } from "../../useQueryState";
import { agentState, canControlAgents, decidesLabel, errors24h, fmtAgo, hasErrors, pct, rememberAgents, type Agent } from "../../agents";
import { REPORT_AGENT, type RunnerOut } from "../../runners";
import { fmtDateTime, fmtNum } from "../../format";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { AgentStateBadge, AgentSwitch, AgentsTabs, ControlButtons, ControlDialog, FilterChips, FilterSearch, ModeBadge, type Op } from "./common";
import { FlagState, NoticeBar, RunButton, RunLine, RunStatusBadge, type Notice } from "./runners/parts";

export function ErrorRate({ a }: { a: Agent }) {
  const e = a.errors;
  const tone = e.exceeded ? "text-danger" : e.rate !== null && e.rate > 0 ? "text-warning" : "text-ink";
  return (
    <div className="tabular whitespace-nowrap">
      <span className={`font-medium ${tone}`}>{pct(e.rate)}</span>
      <span className="text-muted"> / порог {pct(e.threshold)}</span>
      <div className="text-xs text-muted">
        {e.reviewed ? `${fmtNum(e.errors)} из ${fmtNum(e.reviewed)} размеченных` : "ещё не размечено"}
      </div>
    </div>
  );
}

type Filter = "all" | "active" | "errors" | "paused" | "disabled";
const FILTERS: [Filter, string, (a: Agent, r?: RunnerOut) => boolean][] = [
  ["all", "Все", () => true],
  ["active", "Работают", (a) => a.status === "active"],
  ["errors", "С ошибками", (a, r) => hasErrors(a, r)],
  ["paused", "Пауза и стоп", (a) => a.status === "paused" || a.status === "stopped"],
  ["disabled", "Выключены", (a) => a.status === "disabled"],
];

const norm = (s: string) => s.toLocaleLowerCase("ru-RU").replace(/ё/g, "е").trim();

/** Последний запуск исполнителя, а если исполнителя нет — последнее действие агента */
function LastRun({ a, r }: { a: Agent; r?: RunnerOut }) {
  if (r?.last_run) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1" title={fmtDateTime(r.last_run.started_at)}>
        <RunStatusBadge status={r.last_run.status} />
        <span className="tabular whitespace-nowrap text-sm text-ink-2">{fmtAgo(r.last_run.started_at)}</span>
      </div>
    );
  }
  if (a.last_action_at) return <span className="text-sm text-ink-2" title={fmtDateTime(a.last_action_at)}>действие {fmtAgo(a.last_action_at)}</span>;
  return <span className="text-sm text-subtle">{r ? "запусков не было" : "—"}</span>;
}

function Errors24({ a, r }: { a: Agent; r?: RunnerOut }) {
  const n = errors24h(a, r);
  const parts = [r && r.errors_24h ? `${fmtNum(r.errors_24h)} в запусках` : null, a.denied_24h ? `${fmtNum(a.denied_24h)} отказ.` : null].filter(Boolean);
  return (
    <div className="min-w-0">
      <span className={`tabular text-sm font-semibold ${n > 0 ? "text-danger" : "text-ink"}`}>{fmtNum(n)}</span>
      {a.errors.exceeded && <AlertTriangle aria-label="Порог ошибок превышен" className="ml-1 inline h-3.5 w-3.5 align-[-2px] text-danger" />}
      {parts.length > 0 && <div className="text-xs text-muted">{parts.join(" · ")}</div>}
    </div>
  );
}

function Dt({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 min-w-0 break-words text-sm text-ink">{children}</dd>
    </div>
  );
}

/** Раскрытые детали: качество по разметке, исполнитель, ссылки и управление */
function Details({ a, r, control, onOp, onRun }: { a: Agent; r?: RunnerOut; control: boolean; onOp: (op: Op) => void; onRun: (text: string, tone: Notice["tone"]) => void }) {
  return (
    <div data-testid={`agent-details-${a.key}`} className="border-t border-line bg-panel px-4 py-4 sm:px-5">
      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-label="Работа и качество">
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Работа и качество</h3>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Dt label="Режим"><ModeBadge mode={a.mode} title={a.mode_reason} />{a.mode_reason && <div className="mt-1 text-xs text-muted">{a.mode_reason}</div>}</Dt>
            <Dt label="Ошибки по разметке"><ErrorRate a={a} /></Dt>
            <Dt label="Ждут разметки">
              {a.errors.pending ? <Link to={`/agents/review?agent=${a.key}`} className="font-medium text-accent-text hover:underline">{fmtNum(a.errors.pending)}</Link> : <span className="text-subtle">0</span>}
            </Dt>
            <Dt label="За 24 часа">
              <Link to={`/agents/log?agent=${a.key}`} className="tabular hover:text-accent-text hover:underline">{fmtNum(a.actions_24h)} действий</Link>
              {a.denied_24h > 0 && <span className="tabular text-danger"> · {fmtNum(a.denied_24h)} отказов</span>}
            </Dt>
            <Dt label="Действующих токенов">{fmtNum(a.tokens_active)}</Dt>
            <Dt label="Последнее действие">{a.last_action_at ? fmtDateTime(a.last_action_at) : "—"}</Dt>
            <Dt label="Владелец">{a.owner_email ?? "—"}</Dt>
            <Dt label="Уровень риска">{a.risk} из 4</Dt>
            <Dt label="Роль в API"><code className="font-mono text-xs [overflow-wrap:anywhere]">{a.role}</code></Dt>
          </dl>
        </section>
        <section aria-label="Исполнитель">
          <h3 className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">Исполнитель</h3>
          {r ? (
            <div className="space-y-3">
              <FlagState r={r} />
              {r.token_configured === false && (
                <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-warning">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0 break-words">Токен агента не задан на сервере — запуски пропускаются</span>
                </div>
              )}
              {r.last_run ? <RunLine run={r.last_run} /> : <p className="text-sm text-muted">Запусков ещё не было</p>}
              <p className="tabular text-sm text-ink-2">
                За 24 ч: {fmtNum(r.runs_24h)} запусков · {fmtNum(r.actions_24h)} действий · <span className={r.errors_24h ? "font-medium text-danger" : ""}>{fmtNum(r.errors_24h)} ошибок</span>
              </p>
              {r.last_error && (
                <p className="break-words text-sm text-danger">
                  Последняя ошибка: {r.last_error.message} <span className="text-xs opacity-80">· {fmtDateTime(r.last_error.at)}</span>
                </p>
              )}
              {(r.schedule || (r.next_run_at && r.flag.enabled)) && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
                  {r.schedule && <span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5" /> {r.schedule}</span>}
                  {r.next_run_at && r.flag.enabled && <span className="tabular">следующий: {fmtDateTime(r.next_run_at)}</span>}
                </p>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted">Исполнителя нет: агент действует только по запросам со своим токеном.</p>
          )}
        </section>
      </div>
      <div className="mt-4 flex flex-col gap-3 border-t border-line pt-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link to={`/agents/${a.key}`} className="text-accent-text hover:underline">Паспорт и токены</Link>
          {r && <Link to={`/agents/runners/${a.key}`} className="text-accent-text hover:underline">История запусков</Link>}
          <Link to={`/agents/log?agent=${a.key}`} className="text-accent-text hover:underline">Журнал действий</Link>
          {a.key === REPORT_AGENT && (
            <Link to={`/agents/runners/${REPORT_AGENT}/report`} className="inline-flex items-center gap-1 text-accent-text hover:underline"><FileText className="h-3.5 w-3.5" /> Отчёт «что добавить»</Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {r && <RunButton r={r} onDone={onRun} />}
          {control && <ControlButtons agent={a} onOp={onOp} />}
        </div>
      </div>
    </div>
  );
}

export default function AgentsList() {
  const { me } = useSession();
  const { data, error, loading, reload } = useApi<{ items: Agent[] }>("/admin/agents");
  // исполнители — для последнего запуска и ошибок за сутки; их ошибка не мешает списку агентов
  const runners = useApi<{ items: RunnerOut[] }>("/admin/agents/runners");
  const [op, setOp] = useState<{ agent: Agent; op: Op } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const [qs, set] = useQueryState(["q", "status"] as const);
  const control = canControlAgents(me?.roles);
  const items = data?.items;
  useEffect(() => {
    if (items) rememberAgents(items);
  }, [items]);

  const byKey = useMemo(() => new Map((runners.data?.items ?? []).map((r) => [r.agent_key, r])), [runners.data]);
  const filter = (FILTERS.find(([k]) => k === qs.status) ?? FILTERS[0])[0];
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k, , fn]) => [k, (items ?? []).filter((a) => fn(a, byKey.get(a.key))).length])), [items, byKey]);
  const shown = useMemo(() => {
    const q = norm(qs.q);
    const fn = FILTERS.find(([k]) => k === filter)![2];
    return (items ?? []).filter((a) => fn(a, byKey.get(a.key)) && (!q || norm(`${a.name} ${a.key} ${a.decides} ${a.owner_email ?? ""}`).includes(q)));
  }, [items, byKey, filter, qs.q]);

  const refresh = () => { reload(); runners.reload(); };
  const toggle = (k: string) => setOpen((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const onRun = (text: string, tone: Notice["tone"]) => { setNotice({ text, tone }); runners.reload(); };
  const busy = loading || runners.loading;

  return (
    <>
      <PageHeader
        title="Агенты"
        subtitle="Состояние, последний запуск и ошибки за сутки. Подробности — по стрелке в строке"
        actions={
          <Button onClick={refresh} disabled={busy}>
            <RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <AgentsTabs />
      <NoticeBar n={notice} />
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!items && loading && <Spinner />}
      {items && items.length === 0 && <Card><Empty>Агентов пока нет: они появятся после регистрации на сервере</Empty></Card>}
      {items && items.length > 0 && (
        <Card bodyClassName="">
          <div className="flex flex-col gap-3 border-b border-line p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
            <FilterChips label="Фильтр по состоянию" value={filter} onChange={(k) => set({ status: k === "all" ? "" : k })} items={FILTERS.map(([k, l]) => [k, l, counts[k] ?? 0])} />
            <FilterSearch className="lg:w-72" label="Поиск агента" placeholder="Название, ключ или владелец" value={qs.q} onChange={(v) => set({ q: v })} />
          </div>
          {runners.error && <p className="border-b border-line px-4 py-2 text-xs text-muted">Запуски исполнителей не загрузились — последний запуск и ошибки запусков не показаны.</p>}
          {/* шапка колонок — только на широком экране */}
          <div aria-hidden="true" className="hidden grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_96px] gap-4 border-b border-line bg-panel px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-muted lg:grid">
            <span>Агент</span><span>Состояние</span><span>Последний запуск</span><span>Ошибки 24 ч</span><span className="text-right">Вкл.</span>
          </div>
          {shown.length === 0 ? (
            <div data-testid="agents-empty" className="px-4 py-10 text-center text-sm text-muted">
              <p>Ничего не найдено по фильтру</p>
              <Button size="sm" className="mt-3" onClick={() => set({ q: "", status: "" })}>Сбросить фильтры</Button>
            </div>
          ) : (
            <ul className="divide-y divide-line">
              {shown.map((a) => {
                const r = byKey.get(a.key);
                const s = agentState(a, r);
                const isOpen = open.has(a.key);
                return (
                  <li key={a.key} data-testid="agent-row" aria-label={a.name}>
                    <div className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 px-4 py-3 sm:px-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_96px] lg:items-center lg:gap-4 ${a.status === "disabled" ? "text-muted" : ""}`}>
                      <div className="min-w-0">
                        <Link to={`/agents/${a.key}`} className="font-medium text-ink hover:text-accent-text hover:underline">{a.name}</Link>
                        <div data-testid="agent-decides" className="text-xs text-muted lg:truncate" title={`Паспорт: ${a.decides}`}>{decidesLabel(a)}</div>
                      </div>
                      <div className="col-start-2 row-start-1 flex items-center gap-2 lg:col-start-5 lg:justify-end">
                        {control && <AgentSwitch agent={a} onOp={(o) => setOp({ agent: a, op: o })} />}
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          aria-controls={isOpen ? `agent-details-${a.key}` : undefined}
                          aria-label={`Подробнее: ${a.name}`}
                          onClick={() => toggle(a.key)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-2 hover:bg-panel-2"
                        >
                          <ChevronDown className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                        </button>
                      </div>
                      <div className="col-span-2 lg:col-span-1 lg:col-start-2 lg:row-start-1"><AgentStateBadge s={s} compact mode={a.status === "active" ? a.mode : undefined} /></div>
                      <div data-testid="agent-last-run" className="min-w-0 lg:col-start-3 lg:row-start-1">
                        <span className="block text-xs text-muted lg:hidden">Последний запуск</span>
                        <LastRun a={a} r={r} />
                      </div>
                      <div data-testid="agent-errors-24h" className="min-w-0 text-right lg:col-start-4 lg:row-start-1 lg:text-left">
                        <span className="block text-xs text-muted lg:hidden">Ошибки за 24 ч</span>
                        <Errors24 a={a} r={r} />
                      </div>
                    </div>
                    {isOpen && (
                      <div id={`agent-details-${a.key}`}>
                        <Details a={a} r={r} control={control} onOp={(o) => setOp({ agent: a, op: o })} onRun={onRun} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}
      {op && (
        <ControlDialog
          agent={op.agent}
          op={op.op}
          onClose={() => setOp(null)}
          onDone={() => {
            setNotice({ text: `«${op.agent.name}»: ${op.op === "stop" ? "остановлен, токены отозваны" : op.op === "pause" ? "на паузе" : op.op === "mode" ? "режим изменён" : "возобновлён"}`, tone: "ok" });
            refresh();
          }}
        />
      )}
    </>
  );
}
