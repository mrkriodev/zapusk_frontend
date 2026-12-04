import { useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { canControlAgents, pct, type Agent } from "../../agents";
import { fmtDateTime, fmtNum } from "../../format";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, Table, td } from "../../components/ui";
import { AgentStatusBadge, AgentsTabs, ControlButtons, ControlDialog, ModeBadge, type Op } from "./common";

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

export default function AgentsList() {
  const { me } = useSession();
  const { data, error, loading, reload } = useApi<{ items: Agent[] }>("/admin/agents");
  const [op, setOp] = useState<{ agent: Agent; op: Op } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const control = canControlAgents(me?.roles);
  const items = data?.items;

  return (
    <>
      <PageHeader
        title="Агенты"
        subtitle="Агенты платформы этапа 1: статус, режим, доля ошибок по выборке 10 % действий"
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      <AgentsTabs />
      {notice && <div role="status" className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success">{notice}</div>}
      <Card bodyClassName="">
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!items && loading && <Spinner />}
        {items && items.length === 0 && <Empty>Агентов нет</Empty>}
        {items && items.length > 0 && (
          <Table head={["Агент", "Статус", "Режим", "Ошибки", "На разметке", "За 24 ч", "Токены", ""]} minWidth={1100}>
            {items.map((a) => (
              <tr key={a.key} className={`hover:bg-panel ${a.status === "disabled" ? "text-muted" : ""}`}>
                <td className={`${td} max-w-[280px]`}>
                  <Link to={`/agents/${a.key}`} className="font-medium text-ink hover:text-accent-text hover:underline">{a.name}</Link>
                  <div className="text-xs text-muted">риск {a.risk} · {a.decides}</div>
                </td>
                <td className={td}>
                  <AgentStatusBadge status={a.status} title={a.status_reason} />
                  {a.status !== "active" && a.status_reason && <div className="mt-1 max-w-[200px] break-words text-xs text-muted">{a.status_reason}</div>}
                </td>
                <td className={td}>
                  <ModeBadge mode={a.mode} title={a.mode_reason} />
                  {a.mode === "prepare" && a.mode_reason && <div className="mt-1 max-w-[200px] break-words text-xs text-muted">{a.mode_reason}</div>}
                </td>
                <td className={td}><ErrorRate a={a} /></td>
                <td className={`${td} tabular`}>
                  {a.errors.pending ? (
                    <Link to={`/agents/review?agent=${a.key}`} className="font-medium text-accent-text hover:underline">{fmtNum(a.errors.pending)}</Link>
                  ) : (
                    <span className="text-subtle">0</span>
                  )}
                </td>
                <td className={`${td} tabular whitespace-nowrap`}>
                  <Link to={`/agents/log?agent=${a.key}`} className="hover:text-accent-text hover:underline">{fmtNum(a.actions_24h)} действий</Link>
                  {a.denied_24h > 0 && <div className="text-xs text-danger">{fmtNum(a.denied_24h)} отказов</div>}
                  {a.last_action_at && <div className="text-xs text-muted">{fmtDateTime(a.last_action_at)}</div>}
                </td>
                <td className={`${td} tabular`}>{fmtNum(a.tokens_active)}</td>
                <td className={`${td} text-right`}>{control && <ControlButtons stack agent={a} onOp={(o) => setOp({ agent: a, op: o })} />}</td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      {op && (
        <ControlDialog
          agent={op.agent}
          op={op.op}
          onClose={() => setOp(null)}
          onDone={() => {
            setNotice(`«${op.agent.name}»: ${op.op === "stop" ? "остановлен, токены отозваны" : op.op === "pause" ? "на паузе" : "возобновлён"}`);
            reload();
          }}
        />
      )}
    </>
  );
}
