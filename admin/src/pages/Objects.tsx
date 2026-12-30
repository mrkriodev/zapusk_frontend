import { useCallback, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import type { ConversationList } from "../types";
import { fmtDateTime, fmtNum, shortId } from "../format";
import ObjectThumb from "../components/ObjectThumb";
import SearchInput from "../components/SearchInput";
import AssemblyList from "./AssemblyList";
import { Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, StatusBadge, Table, td } from "../components/ui";

const LIMIT = 25;

const TABS = [
  ["", "Объекты"],
  ["assemblies", "Сборки"],
] as const;

/** Раздел «Объекты»: отдельные объекты и сборки, собранные из них в проектах. */
export default function Objects() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "assemblies" ? "assemblies" : "";
  const tabs = (
    <div role="tablist" aria-label="Объекты и сборки" className="mb-4 inline-flex gap-1 rounded-full bg-panel-2 p-1">
      {TABS.map(([id, label]) => (
        <button
          key={id}
          role="tab"
          type="button"
          aria-selected={tab === id}
          onClick={() => setParams(id ? { tab: id } : {}, { replace: true })}
          className={`h-9 shrink-0 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${tab === id ? "bg-card text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
  // key: поля поиска у вкладок свои, при переключении начинаются заново
  return tab ? <AssemblyList key="assemblies" tabs={tabs} /> : <ObjectList key="objects" tabs={tabs} />;
}

function ObjectList({ tabs }: { tabs: ReactNode }) {
  const [qs, set] = useQueryState(["q", "owner", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const { data, error, loading, reload } = useApi<ConversationList>(buildPath("/admin/conversations", { q: qs.q, owner: qs.owner, limit: LIMIT, offset }));
  const navigate = useNavigate();
  const onSearch = useCallback((q: string) => set({ q }), [set]);
  const onOwner = useCallback((owner: string) => set({ owner }), [set]);
  // Старый сервер без поля preview — список как раньше, без места под превью и без запросов
  const withPreview = !!data?.items.some((c) => c.preview !== undefined);
  // С превью колонка «Объект» шире: дата и время переносятся на две строки, чтобы таблица уместилась на 1440 без прокрутки
  const dateWrap = withPreview ? "min-w-[96px]" : "whitespace-nowrap";

  return (
    <>
      <PageHeader title="Объекты" subtitle={data ? `Найдено: ${fmtNum(data.total)}` : "Диалоги и модели пользователей"} />
      {tabs}
      <Card bodyClassName="">
        <div className="flex flex-wrap gap-2 border-b border-line p-3 sm:p-4">
          <SearchInput value={qs.q} onChange={onSearch} placeholder="Поиск по названию или ID" className="min-w-[220px] flex-[2]" />
          <SearchInput value={qs.owner} onChange={onOwner} placeholder="Владелец (почта или ID)" className="min-w-[200px] flex-1" />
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
              <Empty>Объектов не нашли</Empty>
            ) : (
              <Table head={["Объект", "Владелец", "Создан", "Обновлён", "Сообщ.", "Версии", "Последнее задание"]} minWidth={900}>
                {data.items.map((c) => (
                  <tr key={c.id} className="cursor-pointer hover:bg-panel" onClick={() => navigate(`/objects/${c.id}`)}>
                    <td className={`${td} ${withPreview ? "max-w-[380px] py-2.5" : "max-w-[320px]"}`}>
                      <div className={withPreview ? "flex items-center gap-3" : undefined}>
                        {withPreview && <ObjectThumb to={`/objects/${c.id}`} preview={c.preview} />}
                        <div className={withPreview ? "min-w-[240px]" : undefined}>
                          <Link to={`/objects/${c.id}`} onClick={(e) => e.stopPropagation()} className="line-clamp-2 font-medium text-ink hover:text-accent-text">
                            {c.title || "Без названия"}
                          </Link>
                          <div className="mt-0.5 font-mono text-xs text-muted">{shortId(c.id)}</div>
                        </div>
                      </div>
                    </td>
                    <td className={`${td} max-w-[240px]`}>
                      {c.owner_email ? <span className="break-words">{c.owner_email}</span> : <span className="whitespace-nowrap text-muted">Аноним · <span className="font-mono text-xs">{shortId(c.owner)}</span></span>}
                    </td>
                    <td className={`${td} tabular text-ink-2 ${dateWrap}`}>{fmtDateTime(c.created_at)}</td>
                    <td className={`${td} tabular text-ink-2 ${dateWrap}`}>{fmtDateTime(c.updated_at)}</td>
                    <td className={`${td} tabular`}>{fmtNum(c.message_count)}</td>
                    <td className={`${td} tabular`}>{fmtNum(c.version_count)}</td>
                    <td className={td}>
                      <StatusBadge status={c.last_job_status} />
                    </td>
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
