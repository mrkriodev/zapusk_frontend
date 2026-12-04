import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Check, RefreshCw, X } from "lucide-react";
import { api, buildPath } from "../../api";
import { useApi } from "../../useApi";
import { useQueryState } from "../../useQueryState";
import { useSession } from "../../session";
import { apiErrorText, canControlAgents, pct, useAgentNames, type ActionsPage, type AgentAction, type ReviewOut } from "../../agents";
import { fmtDateTime, fmtNum } from "../../format";
import { selectCls } from "../../components/selectCls";
import { Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Pagination, Spinner, Table, td } from "../../components/ui";
import { AgentsTabs } from "./common";
import { ActionCell, ResultCell, ReviewBadge } from "./Log";

const LIMIT = 50;

function ErrorNote({ item, onClose, onSubmit }: { item: AgentAction; onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState(item.review_note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      title="Отметить как ошибку"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSubmit(note.trim());
                onClose();
              } catch (e) {
                setError(apiErrorText(e));
                setBusy(false);
              }
            }}
          >
            {busy ? "Сохраняем…" : "Ошибка"}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-ink-2">Действие #{item.id}: {item.action}. Ошибка учитывается в доле ошибок агента; выше порога агент перейдёт в режим «только подготовка».</p>
      <Field label="Что не так (необязательно)">
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={1000} className="w-full resize-y rounded-xl border border-line-strong bg-card px-3 py-2 text-sm text-ink outline-none focus:border-accent focus:ring-2 focus:ring-accent/20" placeholder="Например: ответ не по запросу" />
      </Field>
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

export default function AgentsReview() {
  const { me } = useSession();
  const [qs, set] = useQueryState(["agent", "status", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const status = qs.status || "pending";
  const { data, error, loading, reload } = useApi<ActionsPage>(buildPath("/admin/agents/review", { agent: qs.agent || undefined, status, limit: LIMIT, offset }));
  const { items: agents, name } = useAgentNames();
  const [busy, setBusy] = useState<number | null>(null);
  const [rowError, setRowError] = useState<{ id: number; text: string } | null>(null);
  const [errorFor, setErrorFor] = useState<AgentAction | null>(null);
  const [notice, setNotice] = useState<{ text: string; warn?: boolean } | null>(null);
  const control = canControlAgents(me?.roles);

  const mark = async (item: AgentAction, verdict: "ok" | "error", note?: string) => {
    setBusy(item.id);
    setRowError(null);
    try {
      const out = await api<ReviewOut>(`/admin/agents/log/${item.id}/review`, { method: "POST", body: { verdict, note: note || null } });
      const e = out.agent.errors;
      setNotice(
        out.switched_to_prepare
          ? { warn: true, text: `«${out.agent.name}»: доля ошибок ${pct(e.rate)} выше порога ${pct(e.threshold)} — агент переведён в режим «только подготовка»` }
          : { text: `#${item.id} размечено «${verdict === "ok" ? "ок" : "ошибка"}» · ${out.agent.name}: ошибок ${pct(e.rate)} из ${fmtNum(e.reviewed)} размеченных` },
      );
      reload();
    } catch (e) {
      setRowError({ id: item.id, text: apiErrorText(e) });
      if (verdict === "error") throw e;
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <PageHeader
        title="Агенты"
        subtitle={data ? `Разметка выборки: ${fmtNum(data.total)} ${status === "pending" ? "ждут проверки" : "в списке"} · каждое 10-е действие в среднем` : "Разметка случайной выборки действий"}
        actions={<Button onClick={reload} disabled={loading}><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить</Button>}
      />
      <AgentsTabs />
      {notice && (
        <div role="status" className={`mb-4 flex gap-2 rounded-xl px-4 py-2.5 text-sm ${notice.warn ? "bg-warning-soft text-warning" : "bg-success-soft text-success"}`}>
          {notice.warn && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}
      <Card bodyClassName="">
        <div className="grid gap-2 border-b border-line p-3 sm:grid-cols-[repeat(2,minmax(0,240px))] sm:p-4">
          <select aria-label="Агент" className={selectCls} value={qs.agent} onChange={(e) => set({ agent: e.target.value })}>
            <option value="">Все агенты</option>
            {agents.filter((a) => a.status !== "disabled").map((a) => <option key={a.key} value={a.key}>{a.name}</option>)}
          </select>
          <select aria-label="Статус разметки" className={selectCls} value={status} onChange={(e) => set({ status: e.target.value === "pending" ? "" : e.target.value })}>
            <option value="pending">Ждут проверки</option>
            <option value="reviewed">Размеченные</option>
            <option value="all">Вся выборка</option>
          </select>
        </div>
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {data.items.length === 0 ? (
              <Empty>{status === "pending" ? "Всё размечено" : "Записей нет"}</Empty>
            ) : (
              <Table head={["Время", "Агент", "Действие", "Объект", "Результат", "Разметка", ""]} minWidth={1100}>
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-panel">
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(a.at)}<div className="font-mono text-[11px] text-muted">#{a.id}</div></td>
                    <td className={`${td} whitespace-nowrap`}><Link to={`/agents/${a.agent_key}`} className="hover:text-accent-text hover:underline">{name(a.agent_key)}</Link></td>
                    <td className={td}><ActionCell a={a} /></td>
                    <td className={`${td} min-w-[150px] max-w-[220px] font-mono text-xs text-ink-2 [overflow-wrap:anywhere]`}>{a.object ?? <span className="text-subtle">—</span>}</td>
                    <td className={td}><ResultCell a={a} /></td>
                    <td className={td}>
                      <ReviewBadge a={a} />
                      {a.reviewed_by && <div className="mt-0.5 text-[11px] text-muted">{a.reviewed_by}</div>}
                      {a.review_note && <div className="mt-0.5 max-w-[200px] break-words text-xs text-ink-2">{a.review_note}</div>}
                    </td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      {control && (
                        <div className="flex justify-end gap-2">
                          <Button size="sm" disabled={busy === a.id || a.review === "ok"} onClick={() => mark(a, "ok").catch(() => {})} aria-label={`Ок: действие ${a.id}`}>
                            <Check className="h-4 w-4 text-success" /> Ок
                          </Button>
                          <Button size="sm" disabled={busy === a.id || a.review === "error"} onClick={() => setErrorFor(a)} aria-label={`Ошибка: действие ${a.id}`}>
                            <X className="h-4 w-4 text-danger" /> Ошибка
                          </Button>
                        </div>
                      )}
                      {rowError?.id === a.id && <div className="mt-1 text-xs text-danger">{rowError.text}</div>}
                    </td>
                  </tr>
                ))}
              </Table>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </div>
        )}
      </Card>
      {errorFor && <ErrorNote item={errorFor} onClose={() => setErrorFor(null)} onSubmit={(note) => mark(errorFor, "error", note)} />}
    </>
  );
}
