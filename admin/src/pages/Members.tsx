import { useState, type FormEvent } from "react";
import { KeyRound, Lock, Pencil, Trash2, UserPlus } from "lucide-react";
import { ApiError, api } from "../api";
import { useApi } from "../useApi";
import { useSession } from "../session";
import { roleLabel } from "../roles";
import type { Member, Role } from "../types";
import { fmtDate } from "../format";
import RoleChecks from "../components/RoleChecks";
import ApiTokens from "./ApiTokens";
import ReasonModal from "../components/ReasonModal";
import { LOCAL_REASON_HINT, logLocalReason } from "../localAudit";
import { Badge, Button, Card, Empty, ErrorBox, Field, Modal, PageHeader, Spinner, Table, inputCls, td } from "../components/ui";

const errorText = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.status === 404 && e.code === "user_not_found") return "Пользователь с такой почтой не зарегистрирован";
    if (e.code === "already_member" && e.message.startsWith("Конфликт")) return "Этот пользователь уже администратор";
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
};

function AddForm({ onAdded }: { onAdded: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [roles, setRoles] = useState<Role[]>(["support"]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!roles.length) return setError("Выберите хотя бы одну роль");
    setBusy(true);
    setError(null);
    try {
      await api("/admin/members", { method: "POST", body: { email: email.trim(), roles } });
      onAdded(email.trim());
      setEmail("");
      setRoles(["support"]);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Добавить администратора">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Почта зарегистрированного пользователя" hint="Человек должен сначала зарегистрироваться на zapusk.io. При первом входе в панель он настроит 2FA.">
          <input className={`${inputCls} max-w-md`} type="email" required value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="name@example.com" />
        </Field>
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-ink-2">Роли</div>
          <RoleChecks value={roles} onChange={setRoles} />
        </div>
        {error && <ErrorBox error={error} />}
        <Button type="submit" variant="primary" disabled={busy || !email.trim() || !roles.length}>
          <UserPlus className="h-4 w-4" /> {busy ? "Добавляем…" : "Добавить"}
        </Button>
      </form>
    </Card>
  );
}

type Dialog = { kind: "roles" | "remove" | "totp"; member: Member };

function MemberDialog({ dialog, selfId, onClose, onDone }: { dialog: Dialog; selfId?: string; onClose: () => void; onDone: (msg: string) => void }) {
  const { kind, member } = dialog;
  const [roles, setRoles] = useState<Role[]>(member.roles);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/admin/members/${encodeURIComponent(member.user_id)}`;

  // Удаление и сброс 2FA — с причиной (A4). Сервер её пока не принимает: шлём в теле на будущее и пишем в журнал браузера
  if (kind !== "roles") {
    const remove = kind === "remove";
    return (
      <ReasonModal
        title={remove ? "Удалить администратора?" : "Сбросить 2FA?"}
        description={
          remove
            ? `${member.email} потеряет доступ к панели, все его админ-сессии будут завершены. Аккаунт на платформе останется.`
            : `Админ-сессии ${member.email} будут завершены. При следующем входе он заново настроит приложение-аутентификатор по QR-коду.${member.user_id === selfId ? " Это ваш аккаунт: вам придётся войти снова." : ""}`
        }
        confirmLabel={remove ? "Удалить" : "Сбросить 2FA"}
        danger
        hint={LOCAL_REASON_HINT}
        onClose={onClose}
        onSubmit={async (reason) => {
          try {
            if (remove) await api(path, { method: "DELETE", body: { reason } });
            else await api(`${path}/reset-totp`, { method: "POST", body: { reason } });
          } catch (e) {
            throw new Error(errorText(e), { cause: e });
          }
          logLocalReason(remove ? "member.remove" : "member.reset_totp", member.email, reason);
          onDone(remove ? `${member.email} больше не администратор` : `2FA для ${member.email} сброшена`);
        }}
      />
    );
  }

  const submit = async () => {
    if (!roles.length) return setError("Выберите хотя бы одну роль");
    setBusy(true);
    setError(null);
    try {
      await api(path, { method: "PATCH", body: { roles } });
      onDone(`Роли ${member.email} обновлены`);
      onClose();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Роли: ${member.email}`}
      wide
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Отмена</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>
            {busy ? "Выполняется…" : "Сохранить"}
          </Button>
        </>
      }
    >
      <RoleChecks value={roles} onChange={setRoles} />
      {error && <div className="mt-3"><ErrorBox error={error} /></div>}
    </Modal>
  );
}

export default function Members() {
  const { data, error, loading, reload } = useApi<Member[]>("/admin/members");
  const { me } = useSession();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const done = (msg: string) => {
    setNotice(msg);
    reload();
  };

  return (
    <>
      <PageHeader title="Администраторы" subtitle="Доступ к панели и роли сотрудников. 2FA обязательна для всех." />
      {notice && <div className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success">{notice}</div>}
      <div className="space-y-5">
        <AddForm onAdded={(email) => done(`${email} добавлен в администраторы`)} />
        <ApiTokens members={data ?? null} onNotice={setNotice} />
        <Card title={data ? `Список (${data.length})` : "Список"} bodyClassName="">
          {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
          {!data && loading && <Spinner />}
          {data && data.length === 0 && <Empty>Администраторов нет</Empty>}
          {data && data.length > 0 && (
            <Table head={["Администратор", "Роли", "2FA", "Добавил", "Добавлен", ""]} minWidth={960}>
              {data.map((m) => {
                const self = m.user_id === me?.user_id;
                return (
                  <tr key={m.user_id} className="hover:bg-panel">
                    <td className={`${td} max-w-[260px]`}>
                      <div className="break-words font-medium">{m.email}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted">
                        {m.name && <span className="mr-1">{m.name}</span>}
                        {m.is_bootstrap && <Badge tone="warning" title="Задан в настройках сервера (ROCKET_ADMIN_EMAILS), изменить через панель нельзя"><Lock className="mr-1 h-3 w-3" />из конфигурации</Badge>}
                        {self && <Badge tone="accent">это вы</Badge>}
                      </div>
                    </td>
                    <td className={td}>
                      <div className="flex max-w-[340px] flex-wrap gap-1">
                        {m.roles.map((r) => <Badge key={r} tone={r === "superadmin" ? "accent" : "neutral"}>{roleLabel(r)}</Badge>)}
                      </div>
                    </td>
                    <td className={td}>{m.totp_enabled ? <Badge tone="success">включена</Badge> : <Badge tone="warning">не настроена</Badge>}</td>
                    <td className={`${td} whitespace-nowrap text-ink-2`}>{m.added_by_email || "—"}</td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDate(m.created_at)}</td>
                    <td className={`${td} whitespace-nowrap text-right`}>
                      <div className="inline-flex items-center gap-1">
                        {m.is_bootstrap ? (
                          <span className="mr-1 text-xs text-muted">роли только чтение</span>
                        ) : (
                          <Button size="sm" variant="ghost" title={self ? "Нельзя менять свои роли" : "Изменить роли"} aria-label={`Изменить роли ${m.email}`} disabled={self} onClick={() => setDialog({ kind: "roles", member: m })}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" title="Сбросить 2FA" aria-label={`Сбросить 2FA ${m.email}`} disabled={!m.totp_enabled} onClick={() => setDialog({ kind: "totp", member: m })}>
                          <KeyRound className="h-4 w-4" />
                        </Button>
                        {!m.is_bootstrap && (
                          <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-soft" title={self ? "Нельзя удалить себя" : "Удалить"} aria-label={`Удалить ${m.email}`} disabled={self} onClick={() => setDialog({ kind: "remove", member: m })}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </Table>
          )}
        </Card>
      </div>
      {dialog && <MemberDialog dialog={dialog} selfId={me?.user_id} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}
