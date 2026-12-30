import { useCallback } from "react";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import type { AuditList } from "../types";
import { fmtDateTime, fmtNum } from "../format";
import SearchInput from "../components/SearchInput";
import { KeyRound } from "lucide-react";
import { Badge, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../components/ui";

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
  "model.view": "3D-просмотр модели",
  "assembly.open": "Просмотр сборки",
  "assembly.view": "3D-просмотр сборки",
  "factory.org.create": "Создана заявка фабриканта",
  "factory.org.update": "Фабрика: изменены данные",
  "factory.org.bank": "Фабрика: изменены реквизиты",
  "factory.org.file_upload": "Фабрика: загружен документ",
  "factory.org.file_delete": "Фабрика: удалён документ",
  "factory.org.rules": "Фабрика: приняты правила",
  "factory.org.submit": "Фабрика: заявка отправлена",
  "factory.org.check": "Фабрика: отметка проверки",
  "factory.org.approve": "Фабрика: одобрена",
  "factory.org.changes": "Фабрика: на исправления",
  "factory.org.reject": "Фабрика: отклонена",
  "factory.org.suspend": "Фабрика: отключена",
  "factory.org.unsuspend": "Фабрика: подключена снова",
  "factory.org.close_request": "Фабрика: выход запрошен",
  "factory.org.close": "Фабрика: закрыта",
  "factory.org.member": "Фабрика: изменение сотрудников",
  "factory.org.invite": "Фабрика: приглашение",
  "factory.org.file_view": "Фабрика: просмотр документа сотрудником",
  "factory.capability.verify": "Фабрика: проверка строки паспорта",
  "listing.submit": "Заявка в Моделплейс",
  "listing.resubmit": "Повторная подача заявки",
  "listing.withdraw": "Заявка отозвана автором",
  "listing.view": "Просмотр заявки",
  "listing.assign": "Заявка взята в работу",
  "listing.release": "Снято закрепление заявки",
  "listing.decision": "Решение по заявке",
  "reason.create": "Новая причина модерации",
  "reason.update": "Изменение причины модерации",
  "moderation_reason.create": "Новая причина модерации",
  "moderation_reason.update": "Изменение причины модерации",
  "member.add": "Добавление администратора",
  "member.update": "Изменение ролей",
  "member.remove": "Удаление администратора",
  "member.reset_totp": "Сброс 2FA",
  "knowledge.upload": "Загрузка источника знаний",
  "knowledge.source.upload": "Загрузка источника знаний",
  "knowledge.update": "Изменение источника знаний",
  "knowledge.disable": "Отключение источника знаний",
  "knowledge.enable": "Включение источника знаний",
  "knowledge.reindex": "Переиндексация источника",
  "knowledge.retry": "Повтор задания ядра знаний",
  "knowledge.cancel": "Отмена задания ядра знаний",
  "knowledge.eval": "Оценка качества поиска",
  "knowledge.inventory": "Инвентаризация ядра знаний",
  "admin_token.create": "Выпуск служебного токена",
  "admin_token.revoke": "Отзыв служебного токена",
};

/** Действие выполнено по служебному токену (details.via = api_token). */
function viaToken(a: { via?: string | null; details: unknown }): { prefix?: string } | null {
  const d = a.details && typeof a.details === "object" && !Array.isArray(a.details) ? (a.details as Record<string, unknown>) : {};
  if (a.via !== "api_token" && d.via !== "api_token") return null;
  return { prefix: typeof d.token_prefix === "string" ? d.token_prefix : undefined };
}

function Details({ value }: { value: unknown }) {
  if (value === null || value === undefined || (typeof value === "object" && !Object.keys(value as object).length)) return <span className="text-subtle">—</span>;
  const full = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  if (typeof value !== "object" || Array.isArray(value)) {
    return (
      <code className="line-clamp-2 block max-w-[220px] break-all font-mono text-[11.5px] text-ink-2" title={full}>
        {typeof value === "string" ? value : JSON.stringify(value)}
      </code>
    );
  }
  // via и token_prefix показаны пометкой «по токену» в колонке «Кто»
  const entries = Object.entries(value as Record<string, unknown>).filter(([k]) => (k !== "via" && k !== "token_prefix") || (value as Record<string, unknown>).via !== "api_token");
  return (
    <dl className="max-w-[240px] space-y-0.5 font-mono text-[11.5px] leading-snug" title={full}>
      {entries.slice(0, 4).map(([k, v]) => (
        <div key={k} className="flex min-w-0 gap-1">
          <dt className="shrink-0 text-subtle">{k}:</dt>
          <dd className="min-w-0 text-ink-2 [overflow-wrap:anywhere]">{typeof v === "string" ? v : JSON.stringify(v)}</dd>
        </div>
      ))}
      {entries.length > 4 && <div className="text-subtle">… ещё {entries.length - 4}</div>}
    </dl>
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
              <Table head={["Время · IP", "Кто", "Действие", "Объект", "Причина", "Детали"]} minWidth={1000}>
                {data.items.map((a) => (
                  <tr key={a.id} className="hover:bg-panel">
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>
                      {fmtDateTime(a.at)}
                      {a.ip && <div className="font-mono text-[11px] text-muted" title="IP-адрес">{a.ip}</div>}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      {a.actor_email || <span className="text-muted">—</span>}
                      {(() => {
                        const v = viaToken(a);
                        return v ? (
                          <div className="mt-0.5">
                            <Badge tone="accent" title={v.prefix ? `Служебный токен ${v.prefix}…` : "Служебный токен"}>
                              <KeyRound className="mr-1 h-3 w-3" />по токену{v.prefix ? ` · ${v.prefix}…` : ""}
                            </Badge>
                          </div>
                        ) : null;
                      })()}
                    </td>
                    <td className={td}>
                      <div className="whitespace-nowrap">{ACTIONS[a.action] ?? a.action}</div>
                      {ACTIONS[a.action] && <div className="font-mono text-[11px] text-muted">{a.action}</div>}
                    </td>
                    <td className={`${td} whitespace-nowrap`}>
                      {a.target_type || a.target_id ? (
                        <>
                          <div className="text-xs text-muted">{a.target_type}</div>
                          {a.target_id && (
                            <button type="button" className="font-mono text-xs text-ink hover:text-accent-text hover:underline" title={`${a.target_id} — показать все записи по объекту`} onClick={() => set({ target: a.target_id ?? "", offset: "" })}>
                              {a.target_id.length > 13 ? `${a.target_id.slice(0, 8)}…` : a.target_id}
                            </button>
                          )}
                        </>
                      ) : (
                        <span className="text-subtle">—</span>
                      )}
                    </td>
                    <td className={`${td} max-w-[200px] break-words`}>{a.reason || <span className="text-subtle">—</span>}</td>
                    <td className={td}><Details value={a.details} /></td>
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
