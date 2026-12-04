import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, Check, Copy, KeyRound, Plus, Settings2, ShieldOff } from "lucide-react";
import { api } from "../../api";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { KIND, apiErrorText, canControlAgents, canIssueAgentTokens, pct, type AgentDetail, type AgentToken } from "../../agents";
import { fmtDate, fmtDateTime, fmtNum } from "../../format";
import BackLink from "../../components/BackLink";
import ReasonModal from "../../components/ReasonModal";
import { Badge, Button, Card, Empty, ErrorBox, Field, KV, Modal, PageHeader, Spinner, Table, inputCls, td } from "../../components/ui";
import { AgentStatusBadge, ControlButtons, ControlDialog, ModeBadge, type Op } from "./common";
import { ErrorRate } from "./List";

// Агенты с исполнителем (T147) — раздел «Запуски»
const RUNNER_KEYS = ["support_l1", "knowledge_analyst", "lab_engineer"];

type Created = { token: string; item: AgentToken };

function IssueDialog({ agent, onClose, onCreated }: { agent: AgentDetail; onClose: () => void; onCreated: (c: Created) => void }) {
  const [name, setName] = useState(agent.name);
  const [days, setDays] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    if (!name.trim()) return setError("Укажите название");
    setBusy(true);
    setError(null);
    try {
      onCreated(await api<Created>(`/admin/agents/${agent.key}/tokens`, { method: "POST", body: { name: name.trim(), days } }));
    } catch (e) {
      setError(apiErrorText(e));
      setBusy(false);
    }
  };
  return (
    <Modal
      title="Выпустить токен агента"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>
            <KeyRound className="h-4 w-4" /> {busy ? "Выпускаем…" : "Выпустить"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Название" hint="Для какого запуска токен, например «Лаборатория, прод»">
          <input className={inputCls} value={name} maxLength={100} onChange={(e) => { setName(e.target.value); setError(null); }} />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Срок действия</legend>
          <div className="flex flex-wrap gap-2">
            {[30, 60, 90].map((d) => (
              <label key={d} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm ${days === d ? "border-accent bg-accent-soft text-accent-text" : "border-line-strong text-ink"}`}>
                <input type="radio" name="days" className="sr-only" checked={days === d} onChange={() => setDays(d)} />
                {d} дней
              </label>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted">Токен даёт только действия из паспорта агента. Не больше 3 действующих на агента.</p>
        </fieldset>
      </div>
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

function TokenShown({ created, onClose }: { created: Created; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Modal title="Токен выпущен" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Я сохранил токен</Button>}>
      <div className="space-y-3">
        <div role="alert" className="flex gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span><b className="font-semibold">Сохраните сейчас: повторно не показывается.</b> На сервере хранится только хеш.</span>
        </div>
        <code id="agent-token-value" aria-label="Токен" className="block select-all break-all rounded-xl border border-line-strong bg-panel px-3 py-2.5 font-mono text-[13px] leading-relaxed text-ink">{created.token}</code>
        <Button
          variant={copied ? "secondary" : "primary"}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(created.token);
              setCopied(true);
            } catch {
              const el = document.getElementById("agent-token-value");
              if (el) window.getSelection()?.selectAllChildren(el);
            }
          }}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Скопировано" : "Скопировать"}
        </Button>
        <p className="text-xs text-muted">
          Агент передаёт его в заголовке <code className="font-mono">X-Agent-Token</code>. Действует до {fmtDateTime(created.item.expires_at)}.
        </p>
      </div>
    </Modal>
  );
}

function SettingsDialog({ agent, onClose, onDone }: { agent: AgentDetail; onClose: () => void; onDone: () => void }) {
  const [threshold, setThreshold] = useState(String(+(agent.errors.threshold * 100).toFixed(2)));
  const [sample, setSample] = useState(String(+(agent.sample_rate * 100).toFixed(2)));
  const t = Number(threshold.replace(",", "."));
  const s = Number(sample.replace(",", "."));
  const bad = !(t >= 0 && t <= 100) || !(s >= 0 && s <= 100);
  return (
    <ReasonModal
      title="Порог ошибок и выборка"
      confirmLabel="Сохранить"
      minLength={3}
      onClose={onClose}
      extra={
        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <Field label="Порог ошибок, %" hint="Выше порога — автоматически «только подготовка»">
            <input className={inputCls} inputMode="decimal" value={threshold} onChange={(e) => setThreshold(e.target.value)} aria-invalid={bad} />
          </Field>
          <Field label="Выборка на проверку, %" hint="Доля действий, случайно помечаемых на разметку">
            <input className={inputCls} inputMode="decimal" value={sample} onChange={(e) => setSample(e.target.value)} aria-invalid={bad} />
          </Field>
        </div>
      }
      onSubmit={async (reason) => {
        if (bad) throw new Error("Значения — от 0 до 100 %");
        try {
          await api(`/admin/agents/${agent.key}`, { method: "PATCH", body: { reason, error_threshold: t / 100, sample_rate: s / 100 } });
        } catch (e) {
          throw new Error(apiErrorText(e), { cause: e });
        }
        onDone();
      }}
    />
  );
}

function TokenStatus({ t }: { t: AgentToken }) {
  if (t.status === "revoked") return <Badge>отозван</Badge>;
  if (t.status === "expired") return <Badge tone="warning">истёк</Badge>;
  return <Badge tone="success">активен</Badge>;
}

export default function AgentCard() {
  const { key = "" } = useParams();
  const { me } = useSession();
  const { data: a, error, loading, reload } = useApi<AgentDetail>(`/admin/agents/${encodeURIComponent(key)}`);
  const [op, setOp] = useState<Op | null>(null);
  const [issue, setIssue] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [revoke, setRevoke] = useState<AgentToken | null>(null);
  const [settings, setSettings] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const control = canControlAgents(me?.roles);
  const superadmin = canIssueAgentTokens(me?.roles);

  const back = <BackLink to="/agents" label="Агенты" />;
  if (error && !a) return (<>{back}<ErrorBox error={error} onRetry={reload} /></>);
  if (!a) return loading ? <Spinner /> : null;

  return (
    <>
      <PageHeader
        back={back}
        title={a.name}
        subtitle={`${a.role} · риск ${a.risk} · ${a.decides}`}
        actions={control ? <ControlButtons agent={a} size="md" onOp={setOp} /> : undefined}
      />
      {notice && <div role="status" className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success">{notice}</div>}
      {a.errors.exceeded && a.mode === "prepare" && (
        <div role="alert" className="mb-4 flex gap-2 rounded-xl bg-warning-soft px-4 py-2.5 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Доля ошибок {pct(a.errors.rate)} выше порога {pct(a.errors.threshold)}: агент переведён в режим «только подготовка». Действия-исполнения блокируются до возобновления в режиме «Авто».</span>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card
          title="Состояние"
          actions={superadmin && a.status !== "disabled" ? <Button size="sm" variant="ghost" onClick={() => setSettings(true)}><Settings2 className="h-4 w-4" /> Порог и выборка</Button> : undefined}
        >
          <KV
            items={[
              ["Статус", <span key="s"><AgentStatusBadge status={a.status} />{a.status_reason && <span className="ml-2 text-ink-2">{a.status_reason}</span>}</span>],
              ["Режим", <span key="m"><ModeBadge mode={a.mode} />{a.mode_reason && <span className="ml-2 text-ink-2">{a.mode_reason}</span>}</span>],
              ["Ошибки по разметке", <ErrorRate key="e" a={a} />],
              ["Выборка на проверку", `${pct(a.sample_rate, 0)} действий · ждут разметки: ${fmtNum(a.errors.pending)}`],
              ["Счёт ошибок с", fmtDateTime(a.errors.since)],
              ["За 24 часа", `${fmtNum(a.actions_24h)} действий, ${fmtNum(a.denied_24h)} отказов`],
              ["Владелец", a.owner_email ?? "—"],
              ["Последнее действие", a.last_action_at ? fmtDateTime(a.last_action_at) : "—"],
            ]}
          />
          <div className="mt-4 flex flex-wrap gap-3 text-sm">
            <Link to={`/agents/log?agent=${a.key}`} className="text-accent-text hover:underline">Журнал действий</Link>
            <Link to={`/agents/review?agent=${a.key}`} className="text-accent-text hover:underline">Разметка выборки</Link>
            {RUNNER_KEYS.includes(a.key) && <Link to={`/agents/runners/${a.key}`} className="text-accent-text hover:underline">Запуски исполнителя</Link>}
          </div>
        </Card>
        <Card title={`Паспорт: разрешённые действия (${a.allowlist.length})`} bodyClassName="">
          {a.allowlist.length === 0 ? (
            <Empty>Разрешённых действий нет — все запросы получают отказ</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {a.allowlist.map((r) => (
                <li key={r.action + r.method + r.path} className="flex items-start gap-3 px-4 py-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm text-ink">{r.label}</div>
                    <div className="break-all font-mono text-[11px] text-muted">{r.method} {r.path}</div>
                  </div>
                  <Badge tone={r.kind === "execute" ? "warning" : r.kind === "prepare" ? "accent" : "neutral"}>{KIND[r.kind]}</Badge>
                </li>
              ))}
            </ul>
          )}
          {a.not_available.length > 0 && (
            <div className="border-t border-line px-4 py-3 text-xs text-muted">Нет ручки в API, недоступно агенту: {a.not_available.join(", ")}</div>
          )}
          <div className="border-t border-line px-4 py-3 text-xs text-muted">Всё, чего нет в списке, — отказ с записью в журнал.</div>
        </Card>
      </div>
      <div className="mt-4">
        <Card
          title={`Токены агента (${a.tokens_active} активн.)`}
          bodyClassName=""
          actions={superadmin && a.status !== "disabled" ? <Button variant="primary" size="sm" onClick={() => setIssue(true)}><Plus className="h-4 w-4" /> Выпустить токен</Button> : undefined}
        >
          {a.tokens.length === 0 ? (
            <Empty>Токенов нет</Empty>
          ) : (
            <Table head={["Название", "Префикс", "Срок", "Последний запрос", "Статус", ""]} minWidth={820}>
              {a.tokens.map((t) => (
                <tr key={t.id} className={`hover:bg-panel ${t.status === "active" ? "" : "text-muted"}`}>
                  <td className={`${td} max-w-[220px] break-words`}>
                    <div className="font-medium">{t.name}</div>
                    <div className="text-xs text-muted">выпущен {fmtDate(t.created_at)}</div>
                  </td>
                  <td className={td}><code className="whitespace-nowrap rounded bg-panel px-1.5 py-0.5 font-mono text-xs">{t.prefix}…</code></td>
                  <td className={`${td} tabular whitespace-nowrap`}>до {fmtDate(t.expires_at)}</td>
                  <td className={`${td} tabular whitespace-nowrap`}>{t.last_used_at ? fmtDateTime(t.last_used_at) : <span className="text-subtle">не использовался</span>}</td>
                  <td className={`${td} whitespace-nowrap`}><TokenStatus t={t} />{t.revoked_at && <div className="mt-0.5 text-[11px] text-muted">{fmtDate(t.revoked_at)}</div>}</td>
                  <td className={`${td} whitespace-nowrap text-right`}>
                    {t.status === "active" && control && (
                      <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" aria-label={`Отозвать токен ${t.name}`} onClick={() => setRevoke(t)}>
                        <ShieldOff className="h-4 w-4" /> Отозвать
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Card>
      </div>
      {op && <ControlDialog agent={a} op={op} onClose={() => setOp(null)} onDone={() => { setNotice(op === "stop" ? "Агент остановлен, токены отозваны" : op === "pause" ? "Агент на паузе" : "Агент возобновлён"); reload(); }} />}
      {issue && <IssueDialog agent={a} onClose={() => setIssue(false)} onCreated={(c) => { setIssue(false); setCreated(c); reload(); }} />}
      {created && <TokenShown created={created} onClose={() => { setCreated(null); setNotice(`Токен «${created.item.name}» выпущен`); }} />}
      {settings && <SettingsDialog agent={a} onClose={() => setSettings(false)} onDone={() => { setNotice("Настройки сохранены"); reload(); }} />}
      {revoke && (
        <ReasonModal
          title="Отозвать токен?"
          description={`Токен «${revoke.name}» (${revoke.prefix}…) перестанет работать сразу.`}
          confirmLabel="Отозвать"
          danger
          minLength={3}
          onClose={() => setRevoke(null)}
          onSubmit={async (reason) => {
            try {
              await api(`/admin/agents/${a.key}/tokens/${revoke.id}/revoke`, { method: "POST", body: { reason } });
            } catch (e) {
              throw new Error(apiErrorText(e), { cause: e });
            }
            setNotice(`Токен «${revoke.name}» отозван`);
            reload();
          }}
        />
      )}
    </>
  );
}
