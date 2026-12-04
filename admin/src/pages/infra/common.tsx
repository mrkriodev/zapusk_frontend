import { useState, type MouseEvent, type ReactNode } from "react";
import { NavLink, useSearchParams } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useSession } from "../../session";
import { useWidth } from "../../useWidth";
import { useApi } from "../../useApi";
import { Badge, Button, PageHeader } from "../../components/ui";
import { canEditAlertRules, canSeeInfraDetails, DOT, RANGES, stateOf, type InfraRange, type InfraSeries } from "../../infra";
import { seriesFormat, TABS, useRange } from "./hooks";

export function InfraHeader({ updatedAt, loading, onReload, showRange = true }: { updatedAt: number | null; loading: boolean; onReload?: () => void; showRange?: boolean }) {
  const [range, setRange] = useRange();
  const { me } = useSession();
  const full = canSeeInfraDetails(me?.roles);
  return (
    <PageHeader
      title="Инфраструктура"
      subtitle={
        <>
          {full ? "Серверы, сервисы, внешние проверки и оповещения" : "Общий статус платформы и внешние проверки"}
          {updatedAt ? ` · обновлено ${new Date(updatedAt).toLocaleTimeString("ru-RU")}` : ""}
          {onReload ? " · авто каждые 30 с" : ""}
        </>
      }
      actions={
        <>
          {showRange && full && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="Период графиков">
              {RANGES.map((r) => (
                <Button key={r.id} size="sm" variant={r.id === range ? "primary" : "secondary"} aria-pressed={r.id === range} onClick={() => setRange(r.id)}>
                  {r.label}
                </Button>
              ))}
            </div>
          )}
          {onReload && (
            <Button size="sm" onClick={onReload} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
            </Button>
          )}
        </>
      }
    />
  );
}

export function InfraTabs() {
  const { me } = useSession();
  const [params] = useSearchParams();
  const full = canSeeInfraDetails(me?.roles);
  const qs = params.get("range") ? `?range=${params.get("range")}` : "";
  const tabs = full ? TABS.filter((t) => !t.superOnly || canEditAlertRules(me?.roles)) : TABS.slice(0, 1);
  if (tabs.length < 2) return null;
  return (
    <nav aria-label="Инфраструктура" className="thin-scroll -mx-1 mb-4 flex gap-1 overflow-x-auto px-1 py-1 xl:flex-wrap">
      {tabs.map((t) => (
        <NavLink
          key={t.path}
          to={`/infra${t.path ? `/${t.path}` : ""}${qs}`}
          end
          className={({ isActive }) =>
            `inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors ${
              isActive ? "bg-ink text-surface" : "bg-card text-ink-2 ring-1 ring-line-strong hover:bg-panel-2"
            }`
          }
        >
          {t.label}
          {t.stage === 2 && <span className="rounded-full bg-panel-3 px-1.5 py-px text-[10px] font-medium text-muted">скоро</span>}
        </NavLink>
      ))}
    </nav>
  );
}

export function StateBadge({ state }: { state: string | null | undefined }) {
  const [label, tone] = stateOf(state);
  return (
    <Badge tone={tone}>
      <span aria-hidden className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${DOT[tone]}`} />
      {label}
    </Badge>
  );
}

const BAR: Record<string, string> = { success: "bg-accent", warning: "bg-warning", danger: "bg-danger", neutral: "bg-subtle" };

/** Полоса заполнения: CPU, память, диск. */
export function Meter({ label, value, pct, tone = "success" }: { label: ReactNode; value: ReactNode; pct: number | null | undefined; tone?: string }) {
  const w = Math.max(0, Math.min(100, pct ?? 0));
  return (
    <div className="min-w-0">
      <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
        <span className="text-ink-2">{label}</span>
        <span className="tabular ml-auto min-w-0 break-words text-right text-ink">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-panel-2" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(w)} aria-label={typeof label === "string" ? label : undefined}>
        <div className={`h-full rounded-full ${BAR[tone] ?? BAR.success}`} style={{ width: `${w}%` }} />
      </div>
    </div>
  );
}

const RANGE_S: Record<InfraRange, number> = { "1h": 3600, "24h": 86400, "7d": 7 * 86400, "30d": 30 * 86400 };
const tf = new Intl.DateTimeFormat("ru-RU", { hour: "2-digit", minute: "2-digit" });
const df = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit" });
const dtf = new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function niceMax(v: number) {
  if (v <= 0) return 1;
  const mag = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= v) ?? v) as number;
}

/**
 * Временной ряд с линиями порогов (предупреждение — пунктир жёлтый, авария — красный).
 * Пропуски (null) рвут линию. Ось X — весь выбранный период, даже если точек меньше.
 */
export function TimeChart({ series, label, height, compact = false, max: fixedMax, now }: { series: InfraSeries; label: string; height?: number; compact?: boolean; max?: number; now?: number }) {
  const [box, W] = useWidth(compact ? 160 : 260);
  const [hover, setHover] = useState<number | null>(null);
  const H = height ?? (compact ? 64 : W < 500 ? 150 : 180);
  const fmt = seriesFormat(series.unit);
  const pts = series.points.map(([t, v]) => [Date.parse(t), v] as const).filter(([t]) => !Number.isNaN(t));
  const end = now ?? (pts.length ? pts[pts.length - 1][0] : 0);
  const start = end - RANGE_S[series.range] * 1000;
  const vals = pts.map(([, v]) => v).filter((v): v is number => typeof v === "number");
  const top = fixedMax ?? (series.unit === "pct" ? 100 : niceMax(Math.max(series.warn ?? 0, series.crit ?? 0, ...vals) * 1.1));
  const L = compact ? 0 : Math.min(84, Math.max(36, fmt(top).length * 6.6 + 10));
  const R = compact ? 0 : 8;
  const T = compact ? 4 : 10;
  const B = compact ? 4 : 22;
  const plotW = W - L - R;
  const plotH = H - T - B;
  const x = (t: number) => L + ((t - start) / (end - start || 1)) * plotW;
  const y = (v: number) => T + plotH - (Math.min(v, top) / (top || 1)) * plotH;
  let d = "";
  let area = "";
  let prev = false;
  let firstX = 0;
  let lastX = 0;
  const flush = () => {
    if (area) area += `L${lastX.toFixed(1)},${(T + plotH).toFixed(1)}L${firstX.toFixed(1)},${(T + plotH).toFixed(1)}Z`;
  };
  for (const [t, v] of pts) {
    if (typeof v !== "number") {
      if (prev) flush();
      prev = false;
      continue;
    }
    const px = x(t).toFixed(1);
    const py = y(v).toFixed(1);
    if (!prev) {
      firstX = x(t);
      area += `M${px},${(T + plotH).toFixed(1)}L${px},${py}`;
    } else area += `L${px},${py}`;
    d += `${prev ? "L" : "M"}${px},${py}`;
    lastX = x(t);
    prev = true;
  }
  if (prev) flush();
  const ticks = compact ? [] : [0, top / 2, top];
  const nx = W < 500 ? 3 : 5;
  const xTicks: number[] = compact || !pts.length ? [] : Array.from({ length: nx }, (_, i) => start + ((end - start) * i) / (nx - 1));
  const xf = series.range === "1h" || series.range === "24h" ? tf : df;
  const h = hover !== null ? pts[hover] : null;
  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    if (!pts.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const t = start + ((e.clientX - rect.left - L) / (plotW || 1)) * (end - start);
    let best = 0;
    for (let i = 1; i < pts.length; i++) if (Math.abs(pts[i][0] - t) < Math.abs(pts[best][0] - t)) best = i;
    setHover(best);
  };
  return (
    <div ref={box} className="min-w-0 overflow-hidden">
      {!compact && (
        <div className="mb-1 min-h-[18px] text-xs text-muted">
          {h ? (
            <span className="tabular">
              {dtf.format(h[0])}: <b className="font-semibold text-ink">{typeof h[1] === "number" ? fmt(h[1]) : "нет данных"}</b>
            </span>
          ) : (
            "\u00a0"
          )}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label={label} onMouseMove={compact ? undefined : onMove} onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
              {fmt(v)}
            </text>
          </g>
        ))}
        {compact && <line x1={0} x2={W} y1={T + plotH} y2={T + plotH} stroke="var(--color-line)" />}
        {xTicks.map((t, i) => (
          <text key={t} x={x(t)} y={H - 6} textAnchor={i === 0 ? "start" : i === xTicks.length - 1 ? "end" : "middle"} fontSize="11" fill="var(--color-muted)">
            {xf.format(t)}
          </text>
        ))}
        {area && <path d={area} fill="var(--color-accent)" opacity={0.1} />}
        {d && <path d={d} fill="none" stroke="var(--color-accent)" strokeWidth={compact ? 1.5 : 2} strokeLinejoin="round" strokeLinecap="round" />}
        {series.warn != null && series.warn <= top && <line data-threshold="warn" x1={L} x2={W - R} y1={y(series.warn)} y2={y(series.warn)} stroke="var(--color-warning)" strokeDasharray="4 3" strokeWidth={1.2} />}
        {series.crit != null && series.crit <= top && <line data-threshold="crit" x1={L} x2={W - R} y1={y(series.crit)} y2={y(series.crit)} stroke="var(--color-danger)" strokeDasharray="4 3" strokeWidth={1.2} />}
        {h && typeof h[1] === "number" && <circle cx={x(h[0])} cy={y(h[1])} r={4} fill="var(--color-accent)" stroke="var(--color-card)" strokeWidth={2} />}
        {!vals.length && (
          <text x={L + plotW / 2} y={T + plotH / 2 + 4} textAnchor="middle" fontSize="12" fill="var(--color-muted)">
            Нет данных за период
          </text>
        )}
      </svg>
    </div>
  );
}

/** Ряд хоста/сервиса: загружается сам, обновляется вместе с экраном (tick). */
export function SeriesChart({ path, metric, range, label, tick, compact, height, max }: { path: string; metric: string; range: InfraRange; label: string; tick: number; compact?: boolean; height?: number; max?: number }) {
  const { data, error } = useApi<InfraSeries>(`${path}/series?metric=${encodeURIComponent(metric)}&range=${range}`, [tick]);
  if (error && !data) return <div className="py-4 text-center text-xs text-muted">График недоступен</div>;
  if (!data) return <div style={{ height: (height ?? (compact ? 64 : 180)) + (compact ? 0 : 18) }} className="animate-pulse rounded-lg bg-panel" aria-label="Загрузка графика" />;
  return <TimeChart series={data} label={label} compact={compact} height={height} max={max || undefined} />;
}
