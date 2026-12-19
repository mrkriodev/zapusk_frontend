import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Ban, LogOut, Trash2, Unlock } from "lucide-react";
import { api } from "../api";
import { useApi } from "../useApi";
import { useSession } from "../session";
import type { AdminUserDetail } from "../types";
import { fmtDateTime, fmtNum, shortId } from "../format";
import { roleLabel } from "../roles";
import BackLink from "../components/BackLink";
import ReasonModal from "../components/ReasonModal";
import DeleteUserModal from "../components/DeleteUserModal";
import { t, tf } from "../i18n";
import { Badge, Button, Card, Empty, ErrorBox, KV, PageHeader, Spinner, StatusBadge, Table, td } from "../components/ui";

type Action = "block" | "unblock" | "sessions";

export default function UserCard() {
  const { id = "" } = useParams();
  const { me } = useSession();
  const { data: u, error, loading, reload } = useApi<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`);
  const [action, setAction] = useState<Action | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const navigate = useNavigate();

  const run = async (reason: string) => {
    const base = `/admin/users/${encodeURIComponent(id)}`;
    if (action === "block") await api(`${base}/block`, { method: "POST", body: { reason } });
    if (action === "unblock") await api(`${base}/unblock`, { method: "POST", body: { reason } });
    if (action === "sessions") await api(`${base}/sessions`, { method: "DELETE", query: { reason }, body: { reason } });
    setDone(action === "block" ? "Пользователь заблокирован, все его сессии завершены." : action === "unblock" ? "Пользователь разблокирован." : "Все сессии пользователя завершены.");
    reload();
  };

  if (error && !u) return (<><BackLink to="/users" label="Пользователи" /><ErrorBox error={error} onRetry={reload} /></>);
  if (!u) return loading ? <Spinner /> : null;

  const self = me?.user_id === u.id;
  // Удаление — только superadmin (на бэкенде тот же запрет: 403 остальным)
  const superadmin = !!me?.roles?.includes("superadmin");
  return (
    <>
      <PageHeader
        back={<BackLink to="/users" label="Пользователи" />}
        title={u.email}
        subtitle={u.name || "Имя не указано"}
        actions={
          <>
            {u.status === "blocked" ? (
              <Button variant="primary" onClick={() => setAction("unblock")}>
                <Unlock className="h-4 w-4" /> Разблокировать
              </Button>
            ) : (
              <Button variant="danger" disabled={self} title={self ? "Нельзя заблокировать себя" : undefined} onClick={() => setAction("block")}>
                <Ban className="h-4 w-4" /> Заблокировать
              </Button>
            )}
            <Button onClick={() => setAction("sessions")} disabled={!u.session_count}>
              <LogOut className="h-4 w-4" /> Завершить сессии
            </Button>
            {superadmin && (
              <Button variant="danger" onClick={() => setDeleting(true)} data-testid="user-delete">
                <Trash2 className="h-4 w-4" /> {t("udel.button")}
              </Button>
            )}
          </>
        }
      />
      {done && <div className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success">{done}</div>}
      {error && <div className="mb-4"><ErrorBox error={error} onRetry={reload} /></div>}

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card title="Аккаунт">
          <KV
            items={[
              ["Статус", <StatusBadge key="s" status={u.status} />],
              ["ID", <code key="id" className="break-all font-mono text-xs">{u.id}</code>],
              ["Регистрация", fmtDateTime(u.created_at)],
              ["Последний вход", fmtDateTime(u.last_login_at)],
              ["Роли администратора", u.admin_roles?.length ? <span key="r" className="flex flex-wrap gap-1">{u.admin_roles.map((r) => <Badge key={r} tone="accent">{roleLabel(r)}</Badge>)}</span> : "—"],
              ["Объекты / устройства / сессии", `${fmtNum(u.conversation_count)} / ${fmtNum(u.device_count)} / ${fmtNum(u.session_count)}`],
            ]}
          />
          {u.status === "blocked" && (
            <div className="mt-4 rounded-xl border border-danger/25 bg-danger-soft px-4 py-3 text-sm">
              <div className="font-medium text-danger">Заблокирован {fmtDateTime(u.blocked_at)}{u.blocked_by_email || u.blocked_by ? ` · ${u.blocked_by_email || u.blocked_by}` : ""}</div>
              <div className="mt-1 text-ink-2">Причина: {u.blocked_reason || "—"}</div>
            </div>
          )}
        </Card>

        <div className="grid gap-5">
          <Card title={`Устройства (${u.devices.length})`} bodyClassName="">
            {u.devices.length ? (
              <Table head={["Устройство", "Добавлено"]} minWidth={320}>
                {u.devices.map((d) => (
                  <tr key={d.device_id_masked + d.created_at}>
                    <td className={`${td} font-mono text-xs`}>{d.device_id_masked}</td>
                    <td className={`${td} tabular text-ink-2`}>{fmtDateTime(d.created_at)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>Нет привязанных устройств</Empty>
            )}
          </Card>
          <Card title={`Сессии (${u.sessions.length})`} bodyClassName="">
            {u.sessions.length ? (
              <Table head={["Сессия", "Создана", "Истекает"]} minWidth={420}>
                {u.sessions.map((s) => (
                  <tr key={s.id_prefix}>
                    <td className={`${td} font-mono text-xs`}>{s.id_prefix}…</td>
                    <td className={`${td} tabular text-ink-2`}>{fmtDateTime(s.created_at)}</td>
                    <td className={`${td} tabular text-ink-2`}>{fmtDateTime(s.expires_at)}</td>
                  </tr>
                ))}
              </Table>
            ) : (
              <Empty>Активных сессий нет</Empty>
            )}
          </Card>
        </div>
      </div>

      <Card title={`Объекты (${u.conversations.length})`} className="mt-5" bodyClassName="">
        {u.conversations.length ? (
          <Table head={["Название", "Создан", "Обновлён", "Сообщения", "Версии"]} minWidth={640}>
            {u.conversations.map((c) => (
              <tr key={c.id} className="hover:bg-panel">
                <td className={td}>
                  <Link to={`/objects/${c.id}`} className="font-medium text-ink hover:text-accent-text">
                    {c.title || `Без названия · ${shortId(c.id)}`}
                  </Link>
                </td>
                <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(c.created_at)}</td>
                <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(c.updated_at)}</td>
                <td className={`${td} tabular`}>{fmtNum(c.message_count)}</td>
                <td className={`${td} tabular`}>{fmtNum(c.version_count)}</td>
              </tr>
            ))}
          </Table>
        ) : (
          <Empty>У пользователя нет объектов</Empty>
        )}
      </Card>

      {deleting && (
        <DeleteUserModal
          userId={u.id}
          onClose={() => setDeleting(false)}
          onDeleted={(r, email) =>
            navigate("/users", { replace: true, state: { notice: `${tf("udel.done", { email })}${r.notified ? ` ${t("udel.done.mail")}` : ""}` } })
          }
        />
      )}

      {action && (
        <ReasonModal
          title={action === "block" ? `Заблокировать ${u.email}?` : action === "unblock" ? `Разблокировать ${u.email}?` : "Завершить все сессии?"}
          description={
            action === "block"
              ? "Пользователь не сможет войти и пользоваться платформой. Все его сессии будут завершены."
              : action === "unblock"
                ? "Пользователь снова сможет входить на платформу."
                : `Пользователю ${u.email} придётся войти заново на всех устройствах.`
          }
          confirmLabel={action === "block" ? "Заблокировать" : action === "unblock" ? "Разблокировать" : "Завершить сессии"}
          danger={action !== "unblock"}
          onSubmit={run}
          onClose={() => setAction(null)}
        />
      )}
    </>
  );
}
