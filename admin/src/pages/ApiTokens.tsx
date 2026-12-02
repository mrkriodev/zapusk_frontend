import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, KeyRound, Plus, ShieldOff } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import type { Member } from "../types";
import { fmtDate, fmtDateTime } from "../format";
import { selectCls } from "../components/selectCls";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, Spinner, Table, inputCls, td } from "../components/ui";
import ReasonModal from "../components/ReasonModal";
import { LOCAL_REASON_HINT, logLocalReason } from "../localAudit";

/** Служебный API-токен роли «Обучение ядра знаний» (для агента-Исследователя). */
export type ApiToken = {
  id: string;
  name: string;
  prefix: string;
  member?: { user_id: string; email: string; name?: string | null } | null;
  member_user_id?: string;
  member_email?: string | null;
  roles?: string[];
  scopes?: string[];
  expires_at: string;
  created_at?: string | null;
  created_by?: { id: string; email: string | null } | null;
  last_used_at?: string | null;
  last_used_ip?: string | null;
  revoked_at?: string | null;
  revoked_by?: { id: string; email: string | null } | null;
  status?: "active" | "expired" | "revoked";
};
type Created = { token: string; item: ApiToken };

const TRAINER = "knowledge_trainer";
const DAY = 86_400_000;

/** Статус от сервера; локально досчитываем «истёк», если страница открыта давно. */
function tokenStatus(t: ApiToken, now: number) {
  if (t.status === "revoked" || t.revoked_at) return "revoked" as const;
  if (t.status === "expired" || new Date(t.expires_at).getTime() <= now) return "expired" as const;
  return "active" as const;
}

const memberEmail = (t: ApiToken) => t.member?.email ?? t.member_email ?? t.member_user_id ?? "—";

const errorText = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.code === "token_limit") return "У этой записи уже 3 действующих токена — отзовите один из них";
    if (e.code === "member_not_trainer") return "У записи нет роли «Обучение ядра знаний»";
    if (e.code === "member_blocked") return "Аккаунт сотрудника заблокирован — токен выпустить нельзя";
    if (e.code === "member_not_found") return "Сотрудник не найден — обновите список администраторов";
    if (e.code === "already_revoked") return "Токен уже отозван";
    if (e.code === "token_not_found") return "Токен не найден — обновите страницу";
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
};

function StatusBadge({ t, now }: { t: ApiToken; now: number }) {
  const s = tokenStatus(t, now);
  if (s === "revoked") return <Badge tone="neutral" title={t.revoked_at ? `Отозван ${fmtDateTime(t.revoked_at)}` : undefined}>отозван</Badge>;
  if (s === "expired") return <Badge tone="warning">истёк</Badge>;
  const left = Math.ceil((new Date(t.expires_at).getTime() - now) / DAY);
  return left <= 7 ? <Badge tone="warning">активен · {left} дн.</Badge> : <Badge tone="success">активен</Badge>;
}

function IssueDialog({ members, onClose, onCreated }: { members: Member[]; onClose: () => void; onCreated: (c: Created) => void }) {
  const trainers = members.filter((m) => m.roles.includes(TRAINER));
  const [memberId, setMemberId] = useState(trainers[0]?.user_id ?? "");
  const [name, setName] = useState("");
  const [days, setDays] = useState(30);
  const [now] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!memberId) return setError("Выберите запись");
    if (!name.trim()) return setError("Укажите название");
    setBusy(true);
    setError(null);
    try {
      onCreated(await api<Created>("/admin/api-tokens", { method: "POST", body: { member_user_id: memberId, name: name.trim(), days } }));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Выпустить служебный токен"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy || !trainers.length} onClick={submit}>
            <KeyRound className="h-4 w-4" /> {busy ? "Выпускаем…" : "Выпустить"}
          </Button>
        </>
      }
    >
      {trainers.length === 0 ? (
        <p className="text-sm text-ink-2">Сначала добавьте администратора с ролью «Обучение ядра знаний» — токен выпускается на его запись.</p>
      ) : (
        <div className="space-y-4">
          <Field label="Запись" hint="Только записи с ролью «Обучение ядра знаний». Токен даёт только эту роль, даже если у записи есть другие.">
            <select className={selectCls + " w-full"} value={memberId} onChange={(e) => setMemberId(e.target.value)}>
              {trainers.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  {m.name ? `${m.name} · ${m.email}` : m.email}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Название" hint="Для кого или для чего токен, например «Агент-Исследователь»">
            <input className={inputCls} value={name} maxLength={100} onChange={(e) => { setName(e.target.value); setError(null); }} placeholder="Агент-Исследователь" />
          </Field>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-ink-2">Срок действия</legend>
            <div className="flex flex-wrap gap-2">
              {[30, 60, 90].map((d) => (
                <label key={d} className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm ${days === d ? "border-accent bg-accent-soft text-accent" : "border-line-strong text-ink"}`}>
                  <input type="radio" name="days" className="sr-only" checked={days === d} onChange={() => setDays(d)} />
                  {d} дней
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-muted">Действует до {fmtDate(new Date(now + days * DAY).toISOString())}. Доступ — только к разделу «Ядро знаний», без инвентаризации.</p>
          </fieldset>
        </div>
      )}
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

function TokenShown({ created, onClose }: { created: Created; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(created.token);
    } catch {
      // Нет доступа к буферу (http без разрешения) — выделяем текст для Ctrl+C
      const el = document.getElementById("api-token-value");
      if (el) window.getSelection()?.selectAllChildren(el);
      return;
    }
    setCopied(true);
  };
  return (
    <Modal title="Токен выпущен" onClose={onClose} footer={<Button variant="primary" onClick={onClose}>Я сохранил токен</Button>}>
      <div className="space-y-3">
        <div role="alert" className="flex gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-sm text-warning">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span><b className="font-semibold">Сохраните сейчас: повторно не показывается.</b> На сервере хранится только хеш; если токен потерян, отзовите его и выпустите новый.</span>
        </div>
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-ink-2">«{created.item.name}» · {memberEmail(created.item)}</div>
          <code id="api-token-value" aria-label="Токен" className="block select-all break-all rounded-xl border border-line-strong bg-panel px-3 py-2.5 font-mono text-[13px] leading-relaxed text-ink">
            {created.token}
          </code>
          <Button className="mt-2" variant={copied ? "secondary" : "primary"} onClick={copy}>
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Скопировано" : "Скопировать"}
          </Button>
        </div>
        <p className="text-xs text-muted">
          Агент передаёт его в заголовке <code className="font-mono">Authorization: Bearer &lt;токен&gt;</code>. Действует до {fmtDateTime(created.item.expires_at)}.
        </p>
      </div>
    </Modal>
  );
}

function RevokeDialog({ token, onClose, onDone }: { token: ApiToken; onClose: () => void; onDone: () => void }) {
  // Отзыв — с причиной (A4). POST .../revoke тела не принимает: причина уходит в теле на будущее и пишется в журнал браузера
  return (
    <ReasonModal
      title="Отозвать токен?"
      description={`Токен «${token.name}» (${token.prefix}…) для ${memberEmail(token)} перестанет работать сразу. Агент получит ошибку входа; для продолжения работы выпустите новый токен.`}
      confirmLabel="Отозвать"
      danger
      hint={LOCAL_REASON_HINT}
      onClose={onClose}
      onSubmit={async (reason) => {
        try {
          await api(`/admin/api-tokens/${encodeURIComponent(token.id)}/revoke`, { method: "POST", body: { reason } });
        } catch (e) {
          throw new Error(errorText(e), { cause: e });
        }
        logLocalReason("admin_token.revoke", `${token.name} (${token.prefix}…)`, reason);
        onDone();
      }}
    />
  );
}

export default function ApiTokens({ members, onNotice }: { members: Member[] | null; onNotice: (msg: string) => void }) {
  const { data, error, loading, reload } = useApi<ApiToken[] | { items: ApiToken[] }>("/admin/api-tokens");
  const [issue, setIssue] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [revoke, setRevoke] = useState<ApiToken | null>(null);
  const items = data ? (Array.isArray(data) ? data : data.items) : null;
  // «Сейчас» для статуса «истёк»: обновляем раз в минуту
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);
  const active = items?.filter((t) => tokenStatus(t, now) === "active").length ?? 0;

  return (
    <Card
      title={
        <span>
          Служебные токены{items ? ` (${active} активн.)` : ""}
          <span className="mt-0.5 block text-xs font-normal text-muted">Для агентов роли «Обучение ядра знаний»: вход без пароля и 2FA, только раздел «Ядро знаний». Не больше 3 активных на запись, срок до 90 дней.</span>
        </span>
      }
      actions={
        <Button variant="primary" size="sm" disabled={!members} onClick={() => setIssue(true)}>
          <Plus className="h-4 w-4" /> Выпустить токен
        </Button>
      }
      bodyClassName=""
    >
      {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
      {!items && loading && <Spinner />}
      {items && items.length === 0 && <Empty>Токенов нет</Empty>}
      {items && items.length > 0 && (
        <Table head={["Название", "Запись", "Префикс", "Срок", "Последний вход", "Статус", ""]} minWidth={980}>
          {items.map((t) => {
            const st = tokenStatus(t, now);
            return (
              <tr key={t.id} className={`hover:bg-panel ${st === "active" ? "" : "text-muted"}`}>
                <td className={`${td} max-w-[220px]`}>
                  <div className="break-words font-medium">{t.name}</div>
                  {t.created_at && <div className="text-xs text-muted">выпущен {fmtDate(t.created_at)}{t.created_by?.email ? ` · ${t.created_by.email}` : ""}</div>}
                </td>
                <td className={`${td} max-w-[240px] break-words`}>
                  {memberEmail(t)}
                  {t.member?.name && <div className="text-xs text-muted">{t.member.name}</div>}
                </td>
                <td className={td}><code className="whitespace-nowrap rounded bg-panel px-1.5 py-0.5 font-mono text-xs">{t.prefix}…</code></td>
                <td className={`${td} tabular whitespace-nowrap`}>до {fmtDate(t.expires_at)}</td>
                <td className={`${td} tabular whitespace-nowrap`}>
                  {t.last_used_at ? fmtDateTime(t.last_used_at) : <span className="text-subtle">не использовался</span>}
                  {t.last_used_ip && <div className="font-mono text-[11px] text-muted">{t.last_used_ip}</div>}
                </td>
                <td className={`${td} whitespace-nowrap`}>
                  <StatusBadge t={t} now={now} />
                  {st === "revoked" && t.revoked_at && <div className="mt-0.5 text-[11px] text-muted">{fmtDate(t.revoked_at)}{t.revoked_by?.email ? ` · ${t.revoked_by.email}` : ""}</div>}
                </td>
                <td className={`${td} whitespace-nowrap text-right`}>
                  {st === "active" && (
                    <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" aria-label={`Отозвать токен ${t.name}`} onClick={() => setRevoke(t)}>
                      <ShieldOff className="h-4 w-4" /> Отозвать
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
      {issue && members && (
        <IssueDialog
          members={members}
          onClose={() => setIssue(false)}
          onCreated={(c) => {
            setIssue(false);
            setCreated(c);
            reload();
          }}
        />
      )}
      {created && (
        <TokenShown
          created={created}
          onClose={() => {
            setCreated(null);
            onNotice(`Токен «${created.item.name}» выпущен`);
          }}
        />
      )}
      {revoke && (
        <RevokeDialog
          token={revoke}
          onClose={() => setRevoke(null)}
          onDone={() => {
            setRevoke(null);
            onNotice(`Токен «${revoke.name}» отозван`);
            reload();
          }}
        />
      )}
    </Card>
  );
}
