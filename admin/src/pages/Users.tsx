import { useCallback, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import type { UserList } from "../types";
import { fmtDateTime, fmtNum } from "../format";
import { roleLabel } from "../roles";
import SearchInput from "../components/SearchInput";
import { selectCls } from "../components/selectCls";
import { Badge, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, StatusBadge, Table, td } from "../components/ui";

const LIMIT = 25;

export default function Users() {
  const [qs, set] = useQueryState(["q", "status", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { data, error, loading, reload } = useApi<UserList>(buildPath("/admin/users", { q: qs.q, status: qs.status, limit: LIMIT, offset }));
  const navigate = useNavigate();
  const onSearch = useCallback((q: string) => set({ q }), [set]);
  // Уведомление после удаления пользователя (state от карточки); state сразу очищаем, чтобы не всплывало при «назад»
  const location = useLocation();
  const [notice, setNotice] = useState<string | null>(() => (location.state as { notice?: string } | null)?.notice ?? null);
  useEffect(() => {
    if (!notice) return;
    window.history.replaceState({ ...window.history.state, usr: null }, "");
    const timer = window.setTimeout(() => setNotice(null), 8000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <>
      <PageHeader
        title="Пользователи"
        subtitle={data ? `Найдено: ${fmtNum(data.total)} · анонимных владельцев объектов: ${fmtNum(data.anonymous_owners)}` : "Зарегистрированные аккаунты платформы"}
      />
      {notice && (
        <div role="status" className="mb-4 rounded-xl bg-success-soft px-4 py-2.5 text-sm text-success" data-testid="users-notice">
          {notice}
        </div>
      )}
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Поиск по почте или имени" className="min-w-[220px] flex-1" />
          <select aria-label="Статус" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Все статусы</option>
            <option value="active">Активные</option>
            <option value="blocked">Заблокированные</option>
          </select>
        </div>
        {error && (
          <div className="p-4">
            <ErrorBox error={error} onRetry={reload} />
          </div>
        )}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {data.items.length === 0 ? (
              <Empty>Никого не нашли</Empty>
            ) : (
              <Table head={["Пользователь", "Статус", "Регистрация", "Последний вход", "Объекты", "Устройства", "Сессии"]} minWidth={860}>
                {data.items.map((u) => (
                  <tr key={u.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/users/${u.id}`)}>
                    <td className={td}>
                      <Link to={`/users/${u.id}`} className="font-medium text-ink hover:text-accent-text" onClick={(e) => e.stopPropagation()}>
                        {u.email}
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted">
                        {u.name && <span className="mr-1">{u.name}</span>}
                        {u.admin_roles?.map((r) => (
                          <Badge key={r} tone="accent">
                            {roleLabel(r)}
                          </Badge>
                        ))}
                      </div>
                    </td>
                    <td className={td}>
                      <StatusBadge status={u.status} />
                    </td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(u.created_at)}</td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(u.last_login_at)}</td>
                    <td className={`${td} tabular`}>{fmtNum(u.conversation_count)}</td>
                    <td className={`${td} tabular`}>{fmtNum(u.device_count)}</td>
                    <td className={`${td} tabular`}>{fmtNum(u.session_count)}</td>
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
