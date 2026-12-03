import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, RefreshCw } from "lucide-react";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { fmtDateTime, fmtNum } from "../../format";
import { canUpload, collectionLabel, EVAL_TRIGGER, metric, SOURCE_STATUS, type KCoreImpact, type KOverview, type KSourceStatus, type ServiceState } from "../../knowledge";
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { BarList, KnowledgeTabs, LineChart, Tile } from "./common";

const STATE: Record<ServiceState, [string, "success" | "warning" | "danger"]> = {
  ok: ["Работает", "success"],
  degraded: ["С перебоями", "warning"],
  stale: ["Нет сигнала", "warning"],
  down: ["Недоступен", "danger"],
  unavailable: ["Недоступен", "danger"],
  never: ["Ещё не запускался", "danger"],
  unknown: ["Нет данных", "warning"],
};
const st = (s: ServiceState | undefined) => STATE[s ?? "unknown"] ?? STATE.unknown;

const SERIES = [
  ["points_total", "Точки", false],
  ["sources_active", "Источники", false],
  ["hit_at_k", "hit@k", true],
  ["mrr", "MRR", true],
  ["retrievals", "Обращения", false],
] as const;
type SeriesKey = (typeof SERIES)[number][0];

export function CoreChart({ initialPeriod = "30d" }: { initialPeriod?: string }) {
  const [period, setPeriod] = useState(initialPeriod);
  const [key, setKey] = useState<SeriesKey>("points_total");
  const { data, error, loading, reload } = useApi<KCoreImpact>(`/admin/knowledge/impact/core?period=${period}`);
  const quality = SERIES.find((s) => s[0] === key)?.[2];
  return (
    <Card
      title="Ядро в целом"
      actions={
        <div className="flex flex-wrap gap-1" role="group" aria-label="Период">
          {["7d", "30d", "90d"].map((p) => (
            <Button key={p} size="sm" variant={p === period ? "primary" : "secondary"} aria-pressed={p === period} onClick={() => setPeriod(p)}>
              {p.replace("d", " дн.")}
            </Button>
          ))}
        </div>
      }
    >
      <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Показатель">
        {SERIES.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === key}
            onClick={() => setKey(k)}
            className={`h-8 rounded-full px-3 text-sm font-medium ${k === key ? "bg-accent-strong text-white" : "bg-panel-2 text-ink-2 hover:bg-panel-3"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        loading ? <Spinner /> : null
      ) : data.days.length === 0 ? (
        <Empty>Пока нет ежедневной статистики</Empty>
      ) : (
        <>
          <LineChart
            label={`Ядро знаний: ${SERIES.find((s) => s[0] === key)?.[1]}`}
            data={data.days.map((p) => ({ day: p.day, value: p[key] ?? null }))}
            format={quality ? (v) => v.toLocaleString("ru-RU", { maximumFractionDigits: 2, minimumFractionDigits: 2 }) : (v) => (v >= 10000 ? `${fmtNum(Math.round(v / 1000))} тыс.` : fmtNum(v))}
            zeroBase={key === "retrievals"}
            markers={(data.markers ?? []).map((a) => ({ day: a.day, title: a.title }))}
          />
          {(data.markers?.length ?? 0) > 0 && (
            <p className="mt-2 flex items-center gap-2 text-xs text-muted">
              <span aria-hidden className="inline-block h-3 w-0 border-l-2 border-dashed border-warning" /> Пунктир — день активации источника
            </p>
          )}
        </>
      )}
    </Card>
  );
}

export default function Monitor() {
  const { me } = useSession();
  const { data, error, loading, reload, updatedAt } = useApi<KOverview>("/admin/knowledge/overview");
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && reload(), 30_000);
    return () => clearInterval(id);
  }, [reload]);
  const s = data;
  const disk = s?.disk;
  const diskState: ServiceState | undefined = disk ? (disk.low ? "degraded" : "ok") : undefined;
  const failed = data?.sources_by_status?.failed ?? 0;
  return (
    <>
      <PageHeader
        title="Ядро знаний"
        subtitle="Источники, обработка и качество поиска базы знаний ЗАПУСК"
        actions={
          <>
            {canUpload(me?.roles) && (
              <Link to="/knowledge/upload" className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent-strong px-4 text-sm font-medium text-white hover:bg-accent-strong-hover active:bg-accent-strong-active">
                <Plus className="h-4 w-4" /> Добавить источник
              </Link>
            )}
            <Button onClick={reload} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
          </>
        }
      />
      <KnowledgeTabs />
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile label={`Сервис поиска · ${st(s?.knowledge_service?.status)[0]}`} tone={st(s?.knowledge_service?.status)[1]} value={s?.knowledge_service?.response_ms != null ? `${fmtNum(s.knowledge_service.response_ms)} мс` : "—"} hint="Время ответа rocket-knowledge" />
            <Tile
              label={`Qdrant · ${st(s?.qdrant?.status)[0]}`}
              tone={st(s?.qdrant?.status)[1]}
              value={s?.qdrant?.version ? `v${s.qdrant.version}` : "—"}
              hint={s?.qdrant?.collections ? `Коллекций: ${s.qdrant.collections.length}` : undefined}
            />
            <Tile
              label={`Обработчик · ${st(s?.worker?.status)[0]}`}
              tone={st(s?.worker?.status)[1]}
              value={s?.worker?.heartbeat_at ? fmtDateTime(s.worker.heartbeat_at) : "—"}
              hint={s?.worker?.current_job_id ? "Последний сигнал · выполняет задание" : "Последний сигнал обработчика"}
            />
            <Tile
              label={`Место на диске · ${disk?.low ? "Мало места" : st(diskState)[0]}`}
              tone={st(diskState)[1]}
              value={disk?.free_gb != null ? `${disk.free_gb.toLocaleString("ru-RU", { maximumFractionDigits: 1 })} ГБ` : "—"}
              hint={disk?.total_gb != null ? `свободно из ${fmtNum(disk.total_gb)} ГБ${disk.min_free_gb ? ` · порог ${disk.min_free_gb} ГБ` : ""}${disk.upload_max_mb ? ` · файл до ${fmtNum(disk.upload_max_mb)} МБ` : ""}` : undefined}
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <Tile label="Точек в ядре" value={fmtNum(data.points_total)} />
            <Tile label="Активных источников" value={fmtNum(data.sources_by_status?.active ?? 0)} />
            <Tile label="В очереди" value={fmtNum(data.queue?.queued ?? 0)} hint={data.queue?.running ? `выполняется: ${data.queue.running}` : undefined} />
            <Tile label="Источников с ошибкой" value={fmtNum(failed)} tone={failed ? "danger" : undefined} />
            <Tile label="Обращений за 24 ч" value={fmtNum(data.retrievals?.h24)} />
            <Tile label="Обращений за 7 дней" value={fmtNum(data.retrievals?.d7)} />
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card title="Точки по коллекциям">
              {data.qdrant?.collections?.length ? (
                <BarList
                  items={data.qdrant.collections.map((c) => ({
                    label: collectionLabel(c.key, c.name_ru),
                    value: c.points ?? 0,
                    hint: c.status && c.status !== "green" ? `· ${c.status === "yellow" ? "оптимизируется" : "ошибка"}` : undefined,
                  }))}
                />
              ) : (
                <Empty>Коллекции не найдены</Empty>
              )}
            </Card>
            <div className="space-y-5">
              <Card title="Источники по статусам">
                <ul className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                  {(Object.keys(SOURCE_STATUS) as KSourceStatus[]).map((k) => (
                    <li key={k} className="flex items-baseline justify-between gap-2">
                      <Link to={`/knowledge/sources?status=${k}`} className="min-w-0 break-words text-ink-2 hover:text-accent-text">
                        {SOURCE_STATUS[k][0]}
                      </Link>
                      <span className="tabular font-medium text-ink">{fmtNum(data.sources_by_status?.[k] ?? 0)}</span>
                    </li>
                  ))}
                </ul>
              </Card>
              <Card title="Последняя оценка" actions={<Link to="/knowledge/quality" className="text-sm font-medium text-accent-text hover:underline">Все прогоны</Link>}>
                {data.last_eval ? (
                  <div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-xs text-muted">hit@{data.last_eval.top_k ?? "k"}</div>
                        <div className="tabular text-xl font-semibold text-ink">{metric(data.last_eval.hit_at_k)}</div>
                      </div>
                      <div>
                        <div className="text-xs text-muted">MRR</div>
                        <div className="tabular text-xl font-semibold text-ink">{metric(data.last_eval.mrr)}</div>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-muted">
                      {EVAL_TRIGGER[data.last_eval.trigger] ?? data.last_eval.trigger} · {fmtDateTime(data.last_eval.created_at)} · запросов: {fmtNum(data.last_eval.queries)}
                    </p>
                  </div>
                ) : (
                  <Empty>Оценок ещё не было</Empty>
                )}
              </Card>
            </div>
          </div>

          <CoreChart />
          {updatedAt && <p className="text-xs text-muted">Обновлено в {new Date(updatedAt).toLocaleTimeString("ru-RU")}, данные обновляются каждые 30 секунд</p>}
        </div>
      )}
    </>
  );
}
