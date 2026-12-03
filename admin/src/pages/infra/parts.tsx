import { Fragment, useState, type ReactNode } from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, HelpCircle } from "lucide-react";
import { Badge, Card, Empty, td } from "../../components/ui";
import { fmtDateTime } from "../../format";
import {
  fmtMs,
  diskTone, DOT, fmtAgo, fmtBps, fmtBytes, fmtGb, fmtLoad, fmtPct, fmtPct1, fmtUptime, overallOf, pctTone, stateOf,
  type InfraCheck, type InfraHost, type InfraOverview, type InfraRange, type InfraService,
} from "../../infra";
import { Meter, SeriesChart, StateBadge } from "./common";

const plural = (n: number, one: string, few: string, many: string) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? one : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? few : many;
};

const BANNER: Record<string, string> = {
  success: "border-success/30 bg-success-soft",
  warning: "border-warning/30 bg-warning-soft",
  danger: "border-danger/40 bg-danger-soft",
  neutral: "border-line bg-panel",
};
const ICON = { success: CheckCircle2, warning: AlertTriangle, danger: AlertOctagon, neutral: HelpCircle };
const TEXT: Record<string, string> = { success: "text-success", warning: "text-warning", danger: "text-danger", neutral: "text-muted" };

/** Полоса общего статуса: «Всё работает» / «Есть перебои» / «Авария», плашки предупреждений и доступность за 30 дн. */
export function StatusBanner({ data }: { data: InfraOverview }) {
  const o = overallOf(data.status);
  const Icon = ICON[o.tone];
  const crit = data.alerts.filter((a) => a.severity === "critical").length;
  const warn = data.alerts.length - crit;
  const counts = data.alerts.length
    ? [warn ? `${warn} ${plural(warn, "предупреждение", "предупреждения", "предупреждений")}` : "", crit ? `${crit} ${plural(crit, "авария", "аварии", "аварий")}` : "аварий нет"].filter(Boolean).join(", ")
    : "открытых предупреждений нет";
  return (
    <section role="status" aria-label={`Общий статус: ${o.label}`} data-status={data.status} className={`mb-5 rounded-2xl border px-4 py-3.5 sm:px-5 ${BANNER[o.tone]}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon className={`h-5 w-5 shrink-0 ${TEXT[o.tone]}`} strokeWidth={2} />
        <h2 className={`text-base font-semibold ${TEXT[o.tone]}`}>{o.label}</h2>
        <span className="text-sm text-ink-2">· {counts}</span>
        {data.sla_30d.length > 0 && (
          <span className="tabular w-full text-[13px] text-ink-2 lg:ml-auto lg:w-auto">
            Доступность за 30 дн.: {data.sla_30d.map((s) => `${s.label} ${s.uptime_pct == null ? "—" : fmtPct(s.uptime_pct, 2)}`).join(" · ")}
          </span>
        )}
      </div>
      {data.alerts.length > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-1.5" aria-label="Открытые предупреждения">
          {data.alerts.map((a) => (
            <li key={a.id}>
              <span
                title={`${a.message ? `${a.message} · ` : ""}с ${fmtDateTime(a.since)}`}
                className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ${a.severity === "critical" ? "bg-danger-strong text-white" : "bg-card text-warning ring-1 ring-warning/30"}`}
              >
                <span className="min-w-0 break-words">{a.title}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const loadOf = (h: InfraHost) => (h.load?.length ? h.load.map(fmtLoad).join(" / ") : "—");

/** Карточка хоста. full — с графиками всех метрик (вкладка «Серверы»), иначе — график CPU и полосы. */
export function HostCard({ host: h, range, tick, full = false }: { host: InfraHost; range: InfraRange; tick: number; full?: boolean }) {
  const t = h.thresholds;
  const memPct = h.mem_total_bytes && h.mem_used_bytes != null ? (h.mem_used_bytes / h.mem_total_bytes) * 100 : null;
  const path = `/admin/infra/hosts/${encodeURIComponent(h.id)}`;
  const info = [h.os, h.vcpu ? `${h.vcpu} vCPU` : null, h.mem_total_bytes ? `${fmtGb(h.mem_total_bytes)} ГБ ОЗУ` : null, h.uptime_s != null ? `аптайм ${fmtUptime(h.uptime_s)}` : null].filter(Boolean).join(" · ");
  return (
    <article aria-label={`Сервер ${h.name}`} className="min-w-0 rounded-2xl border border-line bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-semibold text-ink">{h.name}</h3>
        <StateBadge state={h.state} />
        {h.security_updates != null && (
          <Badge tone={h.security_updates > 0 ? "warning" : "neutral"} title="Ожидающие обновления безопасности ОС">
            обновлений безопасности: {h.security_updates}
          </Badge>
        )}
        {h.reboot_required && <Badge tone="warning">нужна перезагрузка</Badge>}
      </div>
      <div className="mt-1 text-xs text-muted">{h.roles.join(" · ")}</div>
      <div className="mt-0.5 text-xs text-muted">
        {info}
        {h.last_seen_at && ` · снимок ${new Date(h.last_seen_at).toLocaleTimeString("ru-RU")}`}
        {full && h.updates_pending != null && ` · обновлений всего ${h.updates_pending}`}
        {full && h.agent_version && ` · infra-agent ${h.agent_version}`}
      </div>
      {h.docker_error && <div className="mt-1 break-words text-xs text-danger">Docker: {h.docker_error}</div>}

      <div className={`mt-3 grid grid-cols-1 gap-4 ${full ? "md:grid-cols-2" : ""}`}>
        <div className="min-w-0 space-y-1.5">
          <Meter label="CPU" value={`${fmtPct(h.cpu_pct)} · LA ${loadOf(h)}`} pct={h.cpu_pct} tone={pctTone(h.cpu_pct, t.cpu_warn_pct, t.cpu_crit_pct)} />
          <SeriesChart path={path} metric="cpu" range={range} label={`${h.name}: CPU`} tick={tick} compact={!full} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Meter
            label="Память"
            value={`${fmtGb(h.mem_used_bytes)} / ${fmtGb(h.mem_total_bytes)} ГБ (${fmtPct(memPct)})${h.swap_total_bytes ? ` · swap ${fmtGb(h.swap_used_bytes)} ГБ` : " · swap нет"}`}
            pct={memPct}
            tone={pctTone(memPct, t.mem_warn_pct)}
          />
          {full && <SeriesChart path={path} metric="mem_bytes" range={range} label={`${h.name}: память`} tick={tick} max={h.mem_total_bytes ?? undefined} />}
        </div>
        {full && (
          <div className="min-w-0 space-y-1.5">
            <div className="flex text-[13px]">
              <span className="text-ink-2">Load average</span>
              <span className="tabular ml-auto text-ink">{loadOf(h)}</span>
            </div>
            <SeriesChart path={path} metric="load" range={range} label={`${h.name}: load average`} tick={tick} />
          </div>
        )}
        {h.disks.map((d) => {
          const used = d.total_bytes ? ((d.total_bytes - d.free_bytes) / d.total_bytes) * 100 : null;
          const freePct = d.free_pct ?? (d.total_bytes ? (d.free_bytes / d.total_bytes) * 100 : null);
          return (
            <div key={d.mount} className="min-w-0 space-y-1.5">
              <Meter
                label={`Диск ${d.mount}`}
                value={`свободно ${fmtGb(d.free_bytes)} из ${fmtGb(d.total_bytes)} ГБ (${fmtPct(freePct)})`}
                pct={used}
                tone={diskTone(d, t)}
              />
              {full && <SeriesChart path={path} metric={`disk:${d.mount}`} range={range} label={`${h.name}: диск ${d.mount}, свободно`} tick={tick} max={100} />}
            </div>
          );
        })}
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap text-[13px]">
            <span className="text-ink-2">Сеть</span>
            <span className="tabular ml-auto text-ink">
              вх. {fmtBps(h.net_rx_bps)} · исх. {fmtBps(h.net_tx_bps)}
            </span>
          </div>
          {full && <SeriesChart path={path} metric="net_rx" range={range} label={`${h.name}: сеть, входящий`} tick={tick} />}
        </div>
      </div>
      {!h.disks.some((d) => d.mount === "/var/lib/docker") && full && <p className="mt-3 text-xs text-muted">/var/lib/docker на том же разделе, что и /.</p>}
      <p className="mt-2 text-[11px] text-subtle">
        Пороги: CPU {t.cpu_warn_pct} / {t.cpu_crit_pct} %, память {t.mem_warn_pct} %, свободно на диске {t.disk_free_warn_pct} % / {t.disk_free_crit_pct} % или {String(t.disk_free_crit_gb).replace(".", ",")} ГБ
      </p>
    </article>
  );
}

function healthText(s: InfraService): ReactNode {
  const h = s.health;
  if (!h || h.kind === "none" || s.state === "planned_off") return <span className="text-subtle">—</span>;
  if (h.kind === "heartbeat") {
    const tone = h.heartbeat_age_s == null ? "text-muted" : h.heartbeat_age_s > 600 ? "text-danger" : h.heartbeat_age_s > 120 ? "text-warning" : "text-ink";
    return <span className={tone}>пульс {fmtAgo(h.heartbeat_age_s)}</span>;
  }
  if (h.kind === "docker") {
    return (
      <span className={h.ok === false ? "text-danger" : "text-ink"} title={h.message ?? undefined}>
        healthcheck{h.target ? ` ${h.target}` : ""} · {h.ok === false ? (h.message ?? "не проходит") : h.ok ? "проходит" : "—"}
      </span>
    );
  }
  if (h.kind === "checks") return <span className={h.ok === false ? "text-danger" : "text-ink"}>внешние проверки · {h.ok === false ? (h.message ?? "не проходят") : h.ok ? "проходят" : "—"}</span>;
  const kind = h.kind === "tcp" ? "TCP" : h.kind === "sql" ? "SELECT 1" : (h.target ?? "HTTP");
  return (
    <span className={h.ok === false ? "text-danger" : "text-ink"} title={h.message ?? undefined}>
      {kind} · {h.ok === false ? (h.message ?? "нет ответа") : h.latency_ms != null ? `${fmtMs(h.latency_ms)} мс` : "—"}
    </span>
  );
}

function memText(s: InfraService) {
  if (s.mem_bytes == null && s.mem_limit_bytes == null) return "—";
  return `${fmtBytes(s.mem_bytes)} / ${s.mem_limit_bytes ? fmtBytes(s.mem_limit_bytes) : "—"}`;
}
const memTone = (s: InfraService) => (s.mem_bytes && s.mem_limit_bytes && s.mem_bytes / s.mem_limit_bytes >= 0.9 ? "text-warning" : "text-ink");
const KIND: Record<InfraService["kind"], string> = { container: "контейнер", systemd: "systemd", static: "статика" };

function ServiceName({ s }: { s: InfraService }) {
  return (
    <div className="min-w-0">
      <div className="break-words font-medium text-ink sm:whitespace-nowrap">{s.name}</div>
      <div className="text-xs text-muted">{[s.port ? `:${s.port}` : null, s.note, KIND[s.kind]].filter(Boolean).join(" · ")}</div>
      {s.planned_off && s.planned_off_note && <div className="text-xs text-subtle">по плану: {s.planned_off_note}</div>}
    </div>
  );
}

/** Таблица сервисов. На телефоне — список карточек. expandable — графики CPU и памяти по нажатию. */
export function ServicesTable({ items, range, tick, expandable = false }: { items: InfraService[]; range: InfraRange; tick: number; expandable?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!items.length) return <Empty>Сборщик ещё не прислал данных о сервисах</Empty>;
  const head = ["Сервис", "Состояние", "Проверка", "Аптайм", "Перезапуски 24 ч", "CPU", "Память / лимит", "Версия"];
  const charts = (s: InfraService) => (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="min-w-0">
        <div className="text-xs text-muted">CPU</div>
        <SeriesChart path={`/admin/infra/services/${encodeURIComponent(s.id)}`} metric="cpu" range={range} label={`${s.name}: CPU`} tick={tick} />
      </div>
      <div className="min-w-0">
        <div className="text-xs text-muted">Память</div>
        <SeriesChart path={`/admin/infra/services/${encodeURIComponent(s.id)}`} metric="mem" range={range} label={`${s.name}: память`} tick={tick} />
      </div>
    </div>
  );
  return (
    <>
      <div className="thin-scroll hidden overflow-x-auto sm:block">
        <table className="w-full border-collapse text-left text-sm" style={{ minWidth: 900 }}>
          <thead>
            <tr className="border-b border-line bg-panel text-xs font-medium uppercase tracking-wide text-muted">
              {head.map((h) => (
                <th key={h} className={`px-4 py-2.5 font-medium ${h.includes("24") ? "max-w-[110px]" : "whitespace-nowrap"}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {items.map((s) => (
              <Fragment key={s.id}>
                <tr data-service={s.id} data-state={s.state} className={s.state === "down" ? "bg-danger-soft/50" : undefined}>
                  <td className={td}>
                    {expandable ? (
                      <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className="flex items-start gap-1.5 text-left hover:text-accent-text">
                        {open === s.id ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-muted" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
                        <ServiceName s={s} />
                      </button>
                    ) : (
                      <ServiceName s={s} />
                    )}
                  </td>
                  <td className={td}>
                    <StateBadge state={s.state} />
                  </td>
                  <td className={`${td} whitespace-nowrap`}>{healthText(s)}</td>
                  <td className={`${td} tabular whitespace-nowrap`}>{s.state === "planned_off" ? "—" : fmtUptime(s.uptime_s)}</td>
                  <td className={`${td} tabular ${s.restarts_24h ? "font-medium text-warning" : ""}`}>{s.restarts_24h ?? "—"}</td>
                  <td className={`${td} tabular whitespace-nowrap`}>{fmtPct1(s.cpu_pct)}</td>
                  <td className={`${td} tabular whitespace-nowrap ${memTone(s)}`}>{memText(s)}</td>
                  <td className={`${td} max-w-[150px] break-all font-mono text-xs text-ink-2`} title={s.image ?? undefined}>
                    {s.version ?? "—"}
                  </td>
                </tr>
                {expandable && open === s.id && (
                  <tr>
                    <td colSpan={head.length} className="bg-panel px-4 py-4">
                      {charts(s)}
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-line sm:hidden" aria-label="Сервисы">
        {items.map((s) => (
          <li key={s.id} data-service={s.id} data-state={s.state} className="px-4 py-3">
            <div className="flex items-start gap-2">
              <ServiceName s={s} />
              <span className="ml-auto shrink-0">
                <StateBadge state={s.state} />
              </span>
            </div>
            <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
              <dt className="text-muted">Проверка</dt>
              <dd className="min-w-0 break-words text-right">{healthText(s)}</dd>
              <dt className="text-muted">Аптайм · перезапуски</dt>
              <dd className="tabular text-right text-ink">
                {s.state === "planned_off" ? "—" : fmtUptime(s.uptime_s)} · {s.restarts_24h ?? "—"}
              </dd>
              <dt className="text-muted">CPU · память</dt>
              <dd className={`tabular text-right ${memTone(s)}`}>
                {fmtPct1(s.cpu_pct)} · {memText(s)}
              </dd>
              <dt className="text-muted">Версия</dt>
              <dd className="min-w-0 break-all text-right font-mono text-ink-2">{s.version ?? "—"}</dd>
            </dl>
            {expandable && (
              <button type="button" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)} className="mt-2 text-xs font-medium text-accent-text">
                {open === s.id ? "Скрыть графики" : "Графики CPU и памяти"}
              </button>
            )}
            {expandable && open === s.id && <div className="mt-2">{charts(s)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

const tlsTone = (d: number | null) => (d == null ? "text-muted" : d < 7 ? "font-medium text-danger" : d < 14 ? "font-medium text-warning" : "text-ink");
const codeTone = (c: InfraCheck) => (c.state === "down" ? "text-danger" : c.state === "degraded" ? "text-warning" : "text-ink");

function Parts({ parts }: { parts: InfraCheck["parts"] }) {
  if (!parts || !Object.keys(parts).length) return null;
  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {Object.entries(parts).map(([k, v]) => {
        const [, tone] = stateOf(v);
        return (
          <span key={k} className="inline-flex items-center gap-1 rounded-full bg-panel-2 px-1.5 py-px text-[11px] text-ink-2">
            <span aria-hidden className={`h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />
            {k}
          </span>
        );
      })}
    </span>
  );
}

/** Внешние проверки: zapusk.io, admin.zapusk.io, /v1/health (с db и ollama). Видны и роли support. */
export function ChecksCard({ items }: { items: InfraCheck[] }) {
  return (
    <Card title="Внешние проверки" actions={<span className="text-xs text-muted">раз в минуту · HTTP, TLS</span>} bodyClassName="">
      {!items.length ? (
        <Empty>Проверки ещё не запускались</Empty>
      ) : (
        <>
          <div className="thin-scroll hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-left text-sm" style={{ minWidth: 760 }}>
              <thead>
                <tr className="border-b border-line bg-panel text-xs font-medium uppercase tracking-wide text-muted">
                  {["Адрес", "Состояние", "Ответ", "p95 · 24 ч", "Доступность 30 дн.", "Сертификат TLS"].map((h) => (
                    <th key={h} className="whitespace-nowrap px-4 py-2.5 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {items.map((c) => (
                  <tr key={c.id} data-check={c.id} data-state={c.state}>
                    <td className={td}>
                      <div className="font-medium">{c.name}</div>
                      <div className="break-all font-mono text-xs text-muted">{c.url}</div>
                      <Parts parts={c.parts} />
                    </td>
                    <td className={td}>
                      <StateBadge state={c.state} />
                      {!!c.fails_in_row && <div className="mt-1 text-xs text-danger">неудач подряд: {c.fails_in_row}</div>}
                      {c.last_error && c.state !== "ok" && <div className="mt-0.5 max-w-[220px] break-words text-xs text-danger">{c.last_error}</div>}
                    </td>
                    <td className={`${td} tabular whitespace-nowrap ${codeTone(c)}`}>
                      {c.last_code ?? "нет ответа"}
                      {c.last_ms != null && ` · ${fmtMs(c.last_ms)} мс`}
                      {c.last_at && <div className="text-xs text-muted">{new Date(c.last_at).toLocaleTimeString("ru-RU")}</div>}
                    </td>
                    <td className={`${td} tabular`}>{c.p95_ms_24h != null ? `${fmtMs(c.p95_ms_24h)} мс` : "—"}</td>
                    <td className={`${td} tabular`}>{c.uptime_30d_pct != null ? fmtPct(c.uptime_30d_pct, 2) : "—"}</td>
                    <td className={`${td} tabular whitespace-nowrap ${tlsTone(c.tls_days_left)}`} title={c.tls_expires_at ? `до ${fmtDateTime(c.tls_expires_at)}` : undefined}>
                      {c.tls_days_left != null ? `${c.tls_days_left} дн.` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="divide-y divide-line sm:hidden" aria-label="Внешние проверки">
            {items.map((c) => (
              <li key={c.id} data-check={c.id} data-state={c.state} className="px-4 py-3">
                <div className="flex items-start gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-ink">{c.name}</div>
                    <div className="break-all font-mono text-xs text-muted">{c.url}</div>
                  </div>
                  <span className="ml-auto shrink-0">
                    <StateBadge state={c.state} />
                  </span>
                </div>
                <Parts parts={c.parts} />
                {c.last_error && c.state !== "ok" && <div className="mt-1 break-words text-xs text-danger">{c.last_error}</div>}
                <div className="tabular mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-2">
                  <span className={codeTone(c)}>
                    {c.last_code ?? "нет ответа"}
                    {c.last_ms != null && ` · ${fmtMs(c.last_ms)} мс`}
                  </span>
                  <span>p95 {c.p95_ms_24h != null ? `${fmtMs(c.p95_ms_24h)} мс` : "—"}</span>
                  <span>30 дн. {c.uptime_30d_pct != null ? fmtPct(c.uptime_30d_pct, 2) : "—"}</span>
                  <span className={tlsTone(c.tls_days_left)}>TLS {c.tls_days_left != null ? `${c.tls_days_left} дн.` : "—"}</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}
