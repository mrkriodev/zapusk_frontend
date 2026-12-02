import { useApi } from "../../useApi";
import type { InfraHost } from "../../infra";
import { Empty, ErrorBox, Spinner } from "../../components/ui";
import { InfraHeader, InfraTabs } from "./common";
import { useRange, useTick } from "./hooks";
import { HostCard } from "./parts";

export default function InfraServers() {
  const [range] = useRange();
  const [tick, reload] = useTick();
  const { data, error, loading, updatedAt } = useApi<{ items: InfraHost[] }>("/admin/infra/hosts", [tick]);
  return (
    <>
      <InfraHeader updatedAt={updatedAt} loading={loading} onReload={reload} />
      <InfraTabs />
      {error && !data ? (
        <ErrorBox error={error} onRetry={reload} />
      ) : !data ? (
        <Spinner />
      ) : !data.items.length ? (
        <Empty>Сборщик infra-agent ещё не прислал снимков</Empty>
      ) : (
        <div className="space-y-5">
          {data.items.map((h) => (
            <HostCard key={h.id} host={h} range={range} tick={tick} full />
          ))}
          <p className="text-xs text-muted">Хост для расчёта прочности (fem, 16+ ГБ) появится здесь такой же карточкой, когда на нём запустят infra-agent.</p>
        </div>
      )}
    </>
  );
}
