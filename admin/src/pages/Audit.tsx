import { useCallback } from "react";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import type { AuditList } from "../types";
import { fmtDateTime, fmtNum } from "../format";
import SearchInput from "../components/SearchInput";
import { Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../components/ui";

const LIMIT = 50;

/** Подписи для известных действий; неизвестные показываем кодом. */
const ACTIONS: Record<string, string> = {
  "auth.login": "Вход",
  "auth.login_success": "Вход",
  "auth.login.success": "Вход",
  "auth.login_failed": "Неудачный вход",
  "auth.login.failed": "Неудачный вход",
  "auth.totp_failed": "Неверный код 2FA",
  "auth.logout": "Выход",
  "auth.password_ok": "Пароль верен, ждём код 2FA",
  "auth.totp_enabled": "Подключена 2FA",
  "user.block": "Блокировка пользователя",
  "user.unblock": "Разблокировка пользователя",
  "user.sessions_end": "Завершение сессий",
  "user.sessions.delete": "Завершение сессий",
  "conversation.view": "Просмотр объекта",
  "model.download": "Скачивание модели",
  "member.add": "Добавление администратора",
  "member.update": "Изменение ролей",
  "member.remove": "Удаление администратора",
  "member.reset_totp": "Сброс 2FA",
};

function Details({ value }: { value: unknown }) {
  if (value === null || value === undefined || (typeof value === "object" && !Object.keys(value as object).length)) return <span className="text-subtle">—</span>;
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return (
    <code className="line-clamp-2 block max-w-[200px] break-all font-mono text-[11.5px] text-ink-2" title={typeof value === "string" ? value : JSON.stringify(value, null, 2)}>
      {text}
    </code>
  );
}

export default function Audit() {
  const [qs, set] = useQueryState(["actor", "action", "target", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { data, error, loading, reload } = useApi<AuditList>(buildPath("/admin/audit", { actor: qs.actor, action: qs.action, target: qs.target, limit: LIMIT, offset }));
  const onActor = useCallback((actor: string) => set({ actor }), [set]);
  const onAction = useCallback((action: string) => set({ action }), [set]);
  const onTarget = useCallback((target: string) => set({ target }), [set]);

  return (
    <>
      <PageHeader title="Журнал" subtitle={data ? `Записей: ${fmtNum(data.total)} · журнал только для чтения` : "Действия администраторов, входы, просмотры и скачивания"} />
      <Card bodyClassName="">
        <div className="grid gap-2 border-b border-line p-3 sm:grid-cols-3 sm:p-4">
          <SearchInput value={qs.actor} onChange={onActor} placeholder="Кто (почта)" />
          <SearchInput value={qs.action} onChange={onAction} placeholder="Действие: user.block или user.*" />
          <SearchInput value={qs.target} onChange={onTarget} placeholder="Объект (ID)" />
        </div>
        {error && <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {data.items.length === 0 ? (
              <Empty>Записей нет</Empty>
            ) : (
              <Table head={["Время", "Кто", "Действие", "Объект", "Причина", "Детали", "IP"]} minWidth={1000}>
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-panel">
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(a.at)}</td>
                    <td className={`${td} whitespace-nowrap`}>{a.actor_email || <span className="text-muted">—</span>}</td>
                    <td className={td}>
                      <div className="whitespace-nowrap">{ACTIONS[a.action] ?? a.action}</div>
                      {ACTIONS[a.action] && <div className="font-mono text-[11px] text-muted">{a.action}</div>}
                    </td>
                    <td className={`${td} max-w-[180px]`}>
                      {a.target_type || a.target_id ? (
                        <>
                          <div className="text-xs text-muted">{a.target_type}</div>
                          <div className="break-all font-mono text-xs">{a.target_id}</div>
                        </>
                      ) : (
                        <span className="text-subtle">—</span>
                      )}
                    </td>
                    <td className={`${td} max-w-[200px] break-words`}>{a.reason || <span className="text-subtle">—</span>}</td>
                    <td className={td}><Details value={a.details} /></td>
                    <td className={`${td} whitespace-nowrap font-mono text-xs text-ink-2`}>{a.ip || "—"}</td>
                  </tr>
                ))}
              </Table>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </div>
        )}
      </Card>
    </>
  );
}
