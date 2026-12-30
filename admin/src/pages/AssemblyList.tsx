import { useCallback, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import type { AssemblyList as AssemblyListData } from "../types";
import { fmtDateTime, fmtNum, shortId } from "../format";
import ObjectThumb from "../components/ObjectThumb";
import SearchInput from "../components/SearchInput";
import { Badge, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, Table, td } from "../components/ui";

const LIMIT = 25;

/** Вкладка «Сборки» раздела «Объекты»: сборки всех проектов, только просмотр. */
export default function AssemblyList({ tabs }: { tabs: ReactNode }) {
  const [qs, set] = useQueryState(["q", "owner", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { data, error, loading, reload } = useApi<AssemblyListData>(buildPath("/admin/assemblies", { q: qs.q, owner: qs.owner, limit: LIMIT, offset }));
  const navigate = useNavigate();
  const onSearch = useCallback((q: string) => set({ q }), [set]);
  const onOwner = useCallback((owner: string) => set({ owner }), [set]);
  const withPreview = !!data?.items.some((a) => a.preview !== undefined); // старый сервер — список без места под превью
  const oldServer = error?.status === 404; // сервер ещё не обновлён — ручки нет

  return (
    <>
      <PageHeader title="Объекты" subtitle={data ? `Найдено сборок: ${fmtNum(data.total)}` : "Сборки из объектов в проектах"} />
      {tabs}
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Поиск по сборке или проекту" className="min-w-[220px] flex-[2]" />
          <SearchInput value={qs.owner} onChange={onOwner} placeholder="Автор (почта или ID)" className="min-w-[200px] flex-1" />
        </div>
        {error && (oldServer ? <Empty>Список сборок появится после обновления сервера</Empty> : <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div>)}
        {!data && loading && <Spinner />}
        {data && (
          <div className={loading ? "opacity-60 transition-opacity" : ""}>
            {data.items.length === 0 ? (
              <Empty>Сборок не нашли</Empty>
            ) : (
              <Table head={["Сборка", "Проект", "Автор", "Деталей", "Создана", "Обновлена"]} minWidth={940}>
                {data.items.map((a) => (
                  <tr key={a.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/objects/assemblies/${a.id}`)}>
                    <td className={`${td} min-w-[220px] ${withPreview ? "max-w-[380px] py-2.5" : "max-w-[320px]"}`}>
                      <div className={withPreview ? "flex items-center gap-3" : undefined}>
                        {withPreview && <ObjectThumb to={`/objects/assemblies/${a.id}`} preview={a.preview} none="В сборке нет деталей с моделью" />}
                        <div className={withPreview ? "min-w-[180px]" : undefined}>
                          <Link to={`/objects/assemblies/${a.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-medium text-ink hover:text-accent-text">
                            {a.title}
                          </Link>
                          <div className="mt-0.5 font-mono text-xs text-muted">{shortId(a.id)}</div>
                        </div>
                      </div>
                    </td>
                    <td className={`${td} min-w-[180px] max-w-[240px]`}><span className="line-clamp-2 break-words">{a.project_title}</span></td>
                    <td className={`${td} max-w-[240px]`}>{a.author_email ? <span className="break-words">{a.author_email}</span> : <span className="text-muted">Аккаунт удалён</span>}</td>
                    <td className={`${td} tabular whitespace-nowrap`}>
                      {fmtNum(a.parts_count)}
                      {a.missing_count > 0 && <span className="ml-2"><Badge tone="warning">недоступно: {fmtNum(a.missing_count)}</Badge></span>}
                    </td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(a.created_at)}</td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(a.updated_at)}</td>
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
