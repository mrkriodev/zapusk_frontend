import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { buildPath } from "../api";
import { useApi } from "../useApi";
import { useQueryState } from "../useQueryState";
import { useSession } from "../session";
import { canAccess } from "../roles";
import type { JobList } from "../types";
import { fmtDateTime, fmtDuration, fmtNum, shortId } from "../format";
import { selectCls } from "../components/selectCls";
import { Button, Card, Empty, ErrorBox, PageHeader, Pagination, Spinner, StatusBadge, Table, td } from "../components/ui";

const LIMIT = 50;
const REFRESH_MS = 10_000;
// Роды заданий в бэкенде: cad — генерация геометрии, fem — прочностной расчёт
const KINDS: [string, string][] = [
  ["cad", "CAD-генерация"],
  ["fem", "FEM-расчёт"],
];

const timeFmt = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

export default function Jobs() {
  const [qs, set] = useQueryState(["status", "kind", "offset"] as const);
  const offset = Number(qs.offset) || 0;
  const [auto, setAuto] = useState(true);
  const { data, error, loading, reload, updatedAt } = useApi<JobList>(buildPath("/admin/jobs", { status: qs.status, kind: qs.kind, limit: LIMIT, offset }));
  const { me } = useSession();
  const canObjects = canAccess(me?.roles, "objects");

  useEffect(() => {
    if (!auto) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, REFRESH_MS);
    return () => clearInterval(t);
  }, [auto, reload]);

  return (
    <>
      <PageHeader
        title="Очередь заданий"
        subtitle={data ? `Всего: ${fmtNum(data.total)}` : "Генерация CAD, расчёты и другие фоновые задания"}
        actions={
          <>
            <label className="flex h-10 cursor-pointer select-none items-center gap-2 rounded-full px-3 text-sm text-ink-2 ring-1 ring-line-strong">
              <input type="checkbox" className="h-4 w-4 accent-[var(--color-accent)]" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
              Автообновление 10 с
            </label>
            <Button onClick={reload} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
          </>
        }
      />
      <Card bodyClassName="">
        <div className="flex flex-wrap items-center gap-2 border-b border-line p-3 sm:p-4">
          <select aria-label="Статус" className={selectCls} value={qs.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Все статусы</option>
            <option value="queued">В очереди</option>
            <option value="running">Выполняется</option>
            <option value="done">Готово</option>
            <option value="error">Ошибка</option>
          </select>
          <select aria-label="Тип" className={selectCls} value={qs.kind} onChange={(e) => set({ kind: e.target.value })}>
            <option value="">Все типы</option>
            {KINDS.map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
          <span className="tabular ml-auto text-xs text-muted">{updatedAt ? `Обновлено в ${timeFmt.format(updatedAt)}` : ""}</span>
        </div>
        {error && (
          <div className="p-4">
            <ErrorBox error={error} onRetry={reload} />
          </div>
        )}
        {!data && loading && <Spinner />}
        {data && (
          <>
            {data.items.length === 0 ? (
              <Empty>Заданий нет</Empty>
            ) : (
              <Table head={["Задание", "Тип", "Статус", "Объект", "Создано", "Начато", "Завершено", "Ожидание", "Выполнение"]} minWidth={1080}>
                {data.items.map((j) => (
                  <tr key={j.id} className="hover:bg-panel">
                    <td className={`${td} whitespace-nowrap font-mono text-xs`} title={j.id}>
                      {shortId(j.id)}
                    </td>
                    <td className={`${td} font-mono text-xs`}>{j.kind}</td>
                    <td className={td}>
                      <StatusBadge status={j.status} />
                      {j.error && (
                        <div className="mt-1 line-clamp-2 max-w-[240px] break-words text-xs text-danger" title={j.error}>
                          {j.error}
                        </div>
                      )}
                    </td>
                    <td className={`${td} whitespace-nowrap font-mono text-xs`}>
                      {j.conversation_id ? (
                        canObjects ? (
                          <Link to={`/objects/${j.conversation_id}`} className="text-accent-text hover:underline">
                            {shortId(j.conversation_id)}
                          </Link>
                        ) : (
                          shortId(j.conversation_id)
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.created_at)}</td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.started_at)}</td>
                    <td className={`${td} tabular whitespace-nowrap text-ink-2`}>{fmtDateTime(j.finished_at)}</td>
                    <td className={`${td} tabular whitespace-nowrap`}>{fmtDuration(j.wait_s)}</td>
                    <td className={`${td} tabular whitespace-nowrap`}>{fmtDuration(j.run_s)}</td>
                  </tr>
                ))}
              </Table>
            )}
            <Pagination total={data.total} limit={LIMIT} offset={offset} onChange={(o) => set({ offset: String(o || "") })} />
          </>
        )}
      </Card>
    </>
  );
}
