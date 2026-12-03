import { useMemo, useState } from "react";
import { useApi } from "../../useApi";
import { STATE, type InfraService, type InfraState } from "../../infra";
import { Card, ErrorBox, Spinner } from "../../components/ui";
import { InfraHeader, InfraTabs } from "./common";
import { useRange, useTick } from "./hooks";
import { ServicesTable } from "./parts";

const FILTERS: (InfraState | "")[] = ["", "ok", "degraded", "stale", "down", "planned_off"];

export default function InfraServices() {
  const [range] = useRange();
  const [tick, reload] = useTick();
  const [filter, setFilter] = useState<InfraState | "">("");
  const { data, error, loading, updatedAt } = useApi<{ items: InfraService[] }>("/admin/infra/services", [tick]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const s of data?.items ?? []) c[s.state] = (c[s.state] ?? 0) + 1;
    return c;
  }, [data]);
  const items = (data?.items ?? []).filter((s) => !filter || s.state === filter);
  return (
    <>
      <InfraHeader updatedAt={updatedAt} loading={loading} onReload={reload} />
      <InfraTabs />
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : (
        <Card
          title="Сервисы"
          actions={
            <div className="flex flex-wrap gap-1" role="group" aria-label="Фильтр по состоянию">
              {FILTERS.filter((f) => !f || counts[f]).map((f) => (
                <button
                  key={f || "all"}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={`h-8 rounded-full px-3 text-[13px] font-medium ${filter === f ? "bg-accent-strong text-white" : "bg-panel-2 text-ink-2 hover:bg-panel-3"}`}
                >
                  {f ? STATE[f][0] : "Все"} <span className="tabular opacity-80">{f ? counts[f] : data.items.length}</span>
                </button>
              ))}
            </div>
          }
          bodyClassName=""
        >
          <ServicesTable items={items} range={range} tick={tick} expandable />
          <p className="border-t border-line px-4 py-3 text-xs text-muted">
            Контейнеры — через docker-socket-proxy (только чтение), PostgreSQL и Ollama — systemd на хосте. Нажмите на сервис, чтобы открыть графики CPU и памяти. Перезапуск из админки — во второй версии.
          </p>
        </Card>
      )}
    </>
  );
}
