import { useEffect } from "react";
import { Link } from "react-router-dom";
import { useApi } from "../../useApi";
import { useSession } from "../../session";
import { fmtNum } from "../../format";
import { canSeeInfraDetails, fmtBytes, fmtMs, fmtPct1, setInfraStatus, type InfraHost, type InfraOverview, type InfraService } from "../../infra";
import { Badge, Card, Empty, ErrorBox, Spinner, StatCard } from "../../components/ui";
import { InfraHeader, InfraTabs } from "./common";
import { useRange, useTick } from "./hooks";
import { GenerationCard } from "./GenerationCard";
import { ChecksCard, HostCard, ServicesTable, StatusBanner } from "./parts";

const dayTime = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const time = d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
  const y = new Date(today);
  y.setDate(today.getDate() - 1);
  const day = d.toDateString() === today.toDateString() ? "сегодня" : d.toDateString() === y.toDateString() ? "вчера" : d.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit" });
  return { time, day };
};

const FEED: Record<string, [string, "success" | "warning" | "danger" | "neutral"]> = {
  deploy: ["выкатка", "neutral"],
  incident_opened: ["инцидент", "danger"],
  incident_closed: ["закрыт", "success"],
  restart: ["перезапуск", "warning"],
};

export default function InfraSummary() {
  const { me } = useSession();
  const full = canSeeInfraDetails(me?.roles);
  const [range] = useRange();
  const [tick, reload] = useTick();
  const ov = useApi<InfraOverview>("/admin/infra/overview", [tick]);
  // Бэкенд отдаёт hosts прямо в overview; отдельный запрос /hosts — только если их там нет.
  const needHosts = full && !!ov.data && !Array.isArray(ov.data.hosts);
  const hostsApi = useApi<{ items: InfraHost[] }>(needHosts ? "/admin/infra/hosts" : null, [tick, needHosts]);
  const hosts = Array.isArray(ov.data?.hosts) ? { data: { items: ov.data.hosts }, error: null } : hostsApi;
  const services = useApi<{ items: InfraService[] }>(full ? "/admin/infra/services" : null, [tick]);
  useEffect(() => {
    if (ov.data) setInfraStatus(ov.data.status);
  }, [ov.data]);
  const s = ov.data?.summary;
  const b = s?.last_backup;
  const bt = b?.at ? dayTime(b.at) : null;
  const feed = ov.data?.feed;
  return (
    <>
      <InfraHeader updatedAt={ov.updatedAt} loading={ov.loading} onReload={reload} />
      <InfraTabs />
      {ov.error && !ov.data ? (
        <ErrorBox error={ov.error} onRetry={reload} />
      ) : !ov.data ? (
        <Spinner />
      ) : (
        <div className="space-y-5">
          {ov.error && <ErrorBox error={`Не удалось обновить: ${ov.error.message}. Показаны данные на ${ov.updatedAt ? new Date(ov.updatedAt).toLocaleTimeString("ru-RU") : "—"}`} onRetry={reload} />}
          <StatusBanner data={ov.data} />
          {full && s && (
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <StatCard label="Доступность сайтов" value={`${s.sites_up} / ${s.sites_total}`} tone={s.sites_up < s.sites_total ? "danger" : undefined} sub={`zapusk.io · admin · API${s.sites_p95_ms != null ? `, p95 ${fmtMs(s.sites_p95_ms)} мс` : ""}`} />
              <StatCard
                label="Сервисы в работе"
                value={`${s.services_up} / ${s.services_total}`}
                tone={s.services_down ? "danger" : undefined}
                sub={[s.services_down ? `упало: ${s.services_down}` : null, s.services_planned_off ? `выключено по плану: ${s.services_planned_off}` : null].filter(Boolean).join(" · ") || "все в работе"}
              />
              <StatCard
                label="Ошибки 5xx · 24 ч"
                value={fmtPct1(s.http_5xx_share_24h)}
                tone={s.http_5xx_share_24h != null && s.http_5xx_share_24h > s.http_5xx_warn_pct ? "warning" : undefined}
                sub={s.http_requests_24h != null ? `${fmtNum(s.http_5xx_24h)} из ${fmtNum(s.http_requests_24h)} запросов · порог ${s.http_5xx_warn_pct} %` : "метрики API появятся во второй выкатке"}
              />
              <StatCard
                label="Последний бэкап БД"
                value={bt ? bt.time : "нет"}
                tone={!b?.at || (b.status !== "ok" && b.status !== "stale") ? "danger" : b.status === "stale" ? "warning" : undefined}
                sub={b?.error ? `ошибка: ${b.error}` : b && bt ? `${bt.day} · ${fmtBytes(b.size_bytes)} · ${b.offsite ? "копия вне сервера ✓" : "копии вне сервера нет"}` : "бэкап не найден"}
              />
            </div>
          )}

          {full && (
            <Card title="Серверы" actions={<Link to="/infra/servers" className="text-sm font-medium text-accent-text hover:underline">Подробнее</Link>}>
              {hosts.error && !hosts.data ? (
                <ErrorBox error={hosts.error} onRetry={reload} />
              ) : !hosts.data ? (
                <Spinner />
              ) : !hosts.data.items.length ? (
                <Empty>Сборщик infra-agent ещё не прислал снимков</Empty>
              ) : (
                <div className={`grid gap-3 ${hosts.data.items.length > 1 ? "lg:grid-cols-2" : ""}`}>
                  {hosts.data.items.map((h) => (
                    <HostCard key={h.id} host={h} range={range} tick={tick} />
                  ))}
                </div>
              )}
            </Card>
          )}

          {full && (
            <Card title="Сервисы" actions={<Link to="/infra/services" className="text-sm font-medium text-accent-text hover:underline">Подробнее</Link>} bodyClassName="">
              {services.error && !services.data ? (
                <div className="p-4">
                  <ErrorBox error={services.error} onRetry={reload} />
                </div>
              ) : !services.data ? (
                <Spinner />
              ) : (
                <ServicesTable items={services.data.items} range={range} tick={tick} />
              )}
            </Card>
          )}

          {full && <GenerationCard tick={tick} />}

          <ChecksCard items={ov.data.checks} />

          {full && feed && (
            <Card title="Последние события">
              {!feed.length ? (
                <Empty>Выкаток и инцидентов пока не было</Empty>
              ) : (
                <ul className="divide-y divide-line" aria-label="Последние события">
                  {feed.slice(0, 10).map((f) => {
                    const t = dayTime(f.at);
                    const [label, tone] = FEED[f.kind] ?? [f.kind, "neutral"];
                    return (
                      <li key={`${f.kind}-${f.id}-${f.at}`} className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 py-2 text-[13px] first:pt-0 last:pb-0">
                        <span className="tabular w-24 shrink-0 text-xs text-muted">
                          {t.day} {t.time}
                        </span>
                        <Badge tone={f.severity === "critical" && tone !== "success" ? "danger" : f.severity === "warning" && tone !== "success" ? "warning" : tone}>{label}</Badge>
                        <span className="min-w-0 break-words text-ink">{f.title}</span>
                        {f.detail && <span className="min-w-0 break-all text-xs text-muted">{f.detail}</span>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
