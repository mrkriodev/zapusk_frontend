import { useCallback } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useMedia } from "../../useMedia";
import { CONTROL, KIND, RESULT, errorLabel, useAgentNames, type ActionKind, type ActionsPage, type AgentAction } from "../../agents";
import { fmtDateTime, fmtNum } from "../../format";
import SearchInput from "../../components/SearchInput";
import { selectCls } from "../../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";
import { AgentsTabs, ResultBadge } from "./common";

const LIMIT = 50;

export function ReviewBadge({ a }: { a: AgentAction }) {
  if (!a.sampled) return <span className="text-subtle">—</span>;
  if (a.review === "ok") return <Badge tone="success" title={a.reviewed_by ?? undefined}>ок</Badge>;
  if (a.review === "error") return <Badge tone="danger" title={a.review_note ?? a.reviewed_by ?? undefined}>ошибка</Badge>;
  return <Badge tone="accent">на проверке</Badge>;
}

/** Ячейка «Действие»: подпись управления или код инструмента + метод и путь. */
export function ActionCell({ a }: { a: AgentAction }) {
  return (
    <>
      <div className="font-medium md:whitespace-nowrap">{CONTROL[a.action] ?? a.action}</div>
      {a.kind && <div className="text-xs text-muted">{KIND[a.kind as ActionKind] ?? a.kind}</div>}
      {a.path && <div className="max-w-[260px] break-all font-mono text-[11px] text-muted">{a.method} {a.path}</div>}
    </>
  );
}

export function ResultCell({ a }: { a: AgentAction }) {
  return (
    <>
      <ResultBadge result={a.result} />
      {a.http_status && <span className="ml-1.5 font-mono text-[11px] text-muted">{a.http_status}</span>}
      {a.error && <div className="mt-0.5 max-w-[200px] break-words text-xs text-danger" title={a.error}>{errorLabel(a.error)}</div>}
      {a.reason && <div className="mt-0.5 max-w-[220px] break-words text-xs text-ink-2">{a.reason}</div>}
    </>
  );
}

export default function AgentsLog() {
  const [qs, set] = useQueryState(["agent", "result", "kind", "review", "action", "since", "until", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const path = buildPath("/admin/agents/log", {
    agent: qs.agent || undefined,
    result: qs.result || undefined,
    kind: qs.kind || undefined,
    review: qs.review || undefined,
    action: qs.action || undefined,
    since: qs.since ? `${qs.since}T00:00:00` : undefined,
    until: qs.until ? `${qs.until}T23:59:59` : undefined,
    limit: LIMIT,
    offset,
  });
  const { data, error, loading, reload } = useApi<ActionsPage>(path);
  const { items: agents, name } = useAgentNames();
  const wide = useMedia("(min-width: 768px)");
  const onAction = useCallback((action: string) => set({ action }), [set]);

  return (
    <>
      <PageHeader
        title="Агенты"
        subtitle={data ? `Журнал действий: ${fmtNum(data.total)} записей · только чтение` : "Журнал действий агентов"}
        actions={<Button onClick={reload} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить</Button>}
      />
      <AgentsTabs />
      <Card bodyClassName="">
        <div className="grid gap-2 border-b border-line p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-4">
          <select aria-label="Агент" className={selectCls} value={qs.agent} onChange={(e) => set({ agent: e.target.value })}>
            <option value="">Все агенты</option>
            {agents.map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
          </select>
          <select aria-label="Результат" className={selectCls} value={qs.result} onChange={(e) => set({ result: e.target.value })}>
            <option value="">Любой результат</option>
            {Object.entries(RESULT).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select aria-label="Тип действия" className={selectCls} value={qs.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">Любой тип</option>
            {Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select aria-label="Разметка" className={selectCls} value={qs.review} onChange={(e) => set({ review: e.target.value })}>
            <option value="">Разметка: любая</option>
            <option value="pending">На проверке</option>
            <option value="ok">Размечено «ок»</option>
            <option value="error">Размечено «ошибка»</option>
          </select>
          <div className="sm:col-span-2"><SearchInput value={qs.action} onChange={onAction} placeholder="Действие: chat.send или control.*" /></div>
          <label className="flex items-center gap-2 text-sm text-muted">с <input type="date" aria-label="С даты" className={selectCls + " min-w-0 flex-1"} value={qs.since} onChange={(e) => set({ since: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm text-muted">по <input type="date" aria-label="По дату" className={selectCls + " min-w-0 flex-1"} value={qs.until} onChange={(e) => set({ until: e.target.value })} /></label>
        </div>
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {data.items.length === 0 ? (
              <Empty>{Object.entries(qs).some(([k, v]) => k !== "offset" && v) ? "Записей по фильтру нет — измените условия" : "Записей нет: агенты ещё не действовали"}</Empty>
            ) : (
              <>
              {/* телефон — карточками, без таблицы шириной 1150 px */}
              {!wide && <ul className="divide-y divide-line" data-testid="log-list">
                {data.items.map((a) => (
                  <li key={a.id} className="space-y-1 px-4 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Link to={`/agents/${a.agent_key}`} className="font-medium text-ink hover:text-accent-text hover:underline">{name(a.agent_key)}</Link>
                      <span className="tabular text-xs text-muted">{fmtDateTime(a.at)}</span>
                    </div>
                    <div className="min-w-0 [overflow-wrap:anywhere]"><ActionCell a={a} /></div>
                    <div className="flex flex-wrap items-start gap-2"><div className="min-w-0"><ResultCell a={a} /></div>{a.sampled && <ReviewBadge a={a} />}</div>
                    {(a.actor_email || a.object) && <div className="text-xs text-muted [overflow-wrap:anywhere]">{[a.actor_email, a.object].filter(Boolean).join(" · ")}</div>}
                  </li>
                ))}
              </ul>}
              {wide && <div data-testid="log-table">
              <Table head={["Время", "Агент · роль", "Действие", "Объект", "Результат", "Выборка", "Кто"]} minWidth={1150}>
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-panel">
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>
                      {fmtDateTime(a.at)}
                      {a.duration_ms !== null && <div className="text-[11px] text-muted">{fmtNum(a.duration_ms)} мс</div>}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      <Link to={`/agents/${a.agent_key}`} title={a.role} className="hover:text-accent-text hover:underline">{name(a.agent_key)}</Link>
                    </td>
                    <td className={td}><ActionCell a={a} /></td>
                    <td className={`${td} min-w-[150px] max-w-[220px] font-mono text-xs text-ink-2 [overflow-wrap:anywhere]`}>{a.object ?? <span className="text-subtle">—</span>}</td>
                    <td className={td}><ResultCell a={a} /></td>
                    <td className={td}><ReviewBadge a={a} /></td>
                    <td className={`${td} whitespace-nowrap text-xs`}>
                      {a.actor_email ?? <span className="text-subtle">—</span>}
                      {a.token_prefix && <div className="font-mono text-[11px] text-muted">{a.token_prefix}…</div>}
                    </td>
                  </tr>
                ))}
              </Table>
              </div>}
              </>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </div>
        )}
      </Card>
    </>
  );
}
