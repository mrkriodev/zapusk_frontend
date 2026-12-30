import { useState, type ReactNode } from "react";
import { useWidth } from "../../useWidth";
import { NavLink } from "react-router-dom";
import { Check, X } from "lucide-react";
import { useSession } from "../../session";
import { canAccess } from "../../roles";
import { useDraftsEnabled } from "../../spravochnikDrafts";
import { Badge } from "../../components/ui";
import { canUpload, fmtBytes, JOB_STATUS, SOURCE_STATUS, STAGES, type KJob, type KJobStatus, type KSourceStatus } from "../../knowledge";
import { fmtNum } from "../../format";

/**
 * Панель разделов Ядра знаний. Отдельный стиль «сегментов» в общей подложке, чтобы
 * не путать с кнопками действий в шапке; высота подложки = высоте кнопок (40 px).
 * На узком экране (< 640 px) — сетка одинаковых ячеек в две строки: все пункты видны без прокрутки.
 */
export function KnowledgeTabs() {
  const { me } = useSession();
  const drafts = useDraftsEnabled(me?.roles) === true;
  // Владелец агентов видит из Ядра знаний только черновики Справочника — панель разделов ему не нужна
  if (!canAccess(me?.roles, "knowledge")) return null;
  const tabs: { to: string; label: string; short?: string; end?: boolean }[] = [
    { to: "/knowledge", label: "Мониторинг", end: true },
    { to: "/knowledge/sources", label: "Источники" },
    ...(canUpload(me?.roles) ? [{ to: "/knowledge/upload", label: "Добавить источник", short: "Добавить" }] : []),
    { to: "/knowledge/jobs", label: "Задания" },
    { to: "/knowledge/quality", label: "Качество" },
    { to: "/knowledge/report", label: "Отчёт аналитика", short: "Отчёт" },
    ...(drafts ? [{ to: "/knowledge/drafts", label: "Черновики Справочника", short: "Черновики" }] : []),
  ];
  return (
    <nav aria-label="Ядро знаний" className="mb-5 max-w-full">
      <ul className={`grid max-w-full gap-1 rounded-[20px] bg-panel-2 p-1 ring-1 ring-inset ring-line sm:inline-flex sm:flex-wrap ${tabs.length % 3 === 0 || tabs.length === 5 ? "grid-cols-3" : "grid-cols-2"}`}>
        {tabs.map(({ to, label, short, end }) => (
          <li key={to} className="min-w-0">
            <NavLink
              to={to}
              end={end}
              aria-label={short ? label : undefined}
              className={({ isActive }) =>
                `flex h-8 w-full items-center justify-center whitespace-nowrap rounded-full px-2 text-sm font-medium sm:px-3.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${
                  isActive ? "bg-accent-strong text-white shadow-sm" : "text-ink-2 hover:bg-panel-3 hover:text-ink"
                }`
              }
            >
              {short ? (
                <>
                  <span className="sm:hidden">{short}</span>
                  <span className="max-sm:hidden">{label}</span>
                </>
              ) : (
                label
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function SourceStatusBadge({ status }: { status: KSourceStatus }) {
  const [label, tone] = SOURCE_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function JobStatusBadge({ status }: { status: KJobStatus }) {
  const [label, tone] = JOB_STATUS[status] ?? [status, "neutral" as const];
  return <Badge tone={tone}>{label}</Badge>;
}

export function Tile({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "success" | "warning" | "danger" }) {
  const dot = tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : tone === "danger" ? "bg-danger" : null;
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-card px-4 py-3">
      <div className="flex items-center gap-2 text-xs text-muted sm:text-sm">
        {dot && <span aria-hidden className={`h-2 w-2 shrink-0 rounded-full ${dot}`} />}
        <span className="min-w-0 break-words">{label}</span>
      </div>
      <div className="tabular mt-1 break-words text-lg font-semibold text-ink sm:text-xl">{value}</div>
      {hint && <div className="mt-0.5 break-words text-xs text-muted">{hint}</div>}
    </div>
  );
}

const dayLabel = (d: string) => {
  const [, m, day] = d.slice(0, 10).split("-");
  return `${day}.${m}`;
};

function niceScale(min: number, max: number, ticks = 4, integer = false) {
  if (max === min) {
    max = min + 1;
    if (min > 0) min = Math.max(0, min - 1);
  }
  const raw = (max - min) / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  let step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  // Счётчики (точки, источники, обращения) — без дробных подписей оси
  if (integer) step = Math.max(1, Math.ceil(step));
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return { lo, hi, ticks: out };
}

export type LinePoint = { day: string; value: number | null | undefined };

/**
 * Линейный график по дням с маркерами событий (активации источников).
 * zeroBase — ось от нуля (объёмы); иначе — по диапазону данных (метрики качества).
 */
export function LineChart({
  data,
  format = fmtNum,
  label,
  markers = [],
  zeroBase = true,
  height,
  color = "var(--color-accent)",
}: {
  data: LinePoint[];
  format?: (v: number) => string;
  label: string;
  markers?: { day: string; title: string }[];
  zeroBase?: boolean;
  height?: number;
  color?: string;
}) {
  const [box, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const H = height ?? (W < 500 ? 180 : 220);
  const vals = data.map((d) => d.value).filter((v): v is number => typeof v === "number");
  const scale = niceScale(zeroBase ? 0 : vals.length ? Math.min(...vals) : 0, vals.length ? Math.max(...vals) : 1, 4, vals.length > 0 && vals.every(Number.isInteger));
  const tickW = Math.max(...scale.ticks.map((t) => format(t).length)) * 6.6 + 10;
  const L = Math.max(30, Math.min(80, tickW)), R = 8, T = 12, B = 24;
  const plotW = W - L - R, plotH = H - T - B;
  const n = data.length;
  const x = (i: number) => L + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => T + plotH - ((v - scale.lo) / (scale.hi - scale.lo || 1)) * plotH;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));
  let d = "";
  data.forEach((p, i) => {
    if (typeof p.value !== "number") return;
    d += `${d && typeof data[i - 1]?.value === "number" ? "L" : "M"}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`;
  });
  const idx = new Map(data.map((p, i) => [p.day.slice(0, 10), i]));
  const h = hover !== null ? data[hover] : null;
  const hm = h ? markers.filter((m) => m.day.slice(0, 10) === h.day.slice(0, 10)) : [];

  return (
    <div ref={box} className="min-w-0">
      <div className="mb-1 min-h-[20px] text-sm text-muted">
        {h ? (
          <span className="tabular">
            {dayLabel(h.day)}: <b className="font-semibold text-ink">{typeof h.value === "number" ? format(h.value) : "нет данных"}</b>
            {hm.length > 0 && <span className="ml-2 text-accent-text">· {hm.map((m) => m.title).join(", ")}</span>}
          </span>
        ) : (
          "\u00a0"
        )}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label={label} onMouseLeave={() => setHover(null)}>
        {scale.ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
              {format(v)}
            </text>
          </g>
        ))}
        {markers.map((m, k) => {
          const i = idx.get(m.day.slice(0, 10));
          if (i === undefined) return null;
          return (
            <g key={`${m.day}-${k}`}>
              <line x1={x(i)} x2={x(i)} y1={T} y2={T + plotH} stroke="var(--color-warning)" strokeDasharray="3 3" />
              <circle cx={x(i)} cy={T + 3} r={3} fill="var(--color-warning)">
                <title>{`${dayLabel(m.day)}: ${m.title}`}</title>
              </circle>
            </g>
          );
        })}
        <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {/* Одиночные значения (соседи без данных) линия не рисует — показываем точкой */}
        {data.map((p, i) =>
          typeof p.value === "number" && typeof data[i - 1]?.value !== "number" && typeof data[i + 1]?.value !== "number" ? (
            <circle key={`pt-${p.day}`} cx={x(i)} cy={y(p.value)} r={3.5} fill={color} />
          ) : null,
        )}
        {data.map((p, i) => (
          <g key={p.day}>
            <rect x={x(i) - plotW / Math.max(1, n - 1) / 2} y={T} width={plotW / Math.max(1, n - 1)} height={plotH} fill="transparent" onMouseEnter={() => setHover(i)} />
            {i % every === 0 && (n - 1 - i >= every * 0.7 || n === 1) && (
              <text x={x(i)} y={H - 8} textAnchor={i === 0 ? "start" : "middle"} fontSize="11" fill="var(--color-muted)">
                {dayLabel(p.day)}
              </text>
            )}
            {i === n - 1 && n > 1 && (
              <text x={x(i)} y={H - 8} textAnchor="end" fontSize="11" fill="var(--color-muted)">
                {dayLabel(p.day)}
              </text>
            )}
          </g>
        ))}
        {h && typeof h.value === "number" && hover !== null && <circle cx={x(hover)} cy={y(h.value)} r={4} fill={color} stroke="var(--color-card)" strokeWidth={2} />}
      </svg>
    </div>
  );
}

/** Столбцы по категориям (коллекции, домены) — горизонтально, подписи не обрезаются. */
export function BarList({ items, format = fmtNum }: { items: { label: string; value: number; hint?: string }[]; format?: (v: number) => string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-3">
      {items.map((it) => (
        <li key={it.label}>
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="min-w-0 break-words text-ink">{it.label}</span>
            <span className="tabular text-ink-2">
              {format(it.value)}
              {it.hint && <span className="ml-1.5 text-muted">{it.hint}</span>}
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-panel-2">
            <div className="h-full rounded-full bg-accent" style={{ width: `${Math.max(0.5, (it.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ProgressBar({ value, tone = "accent", label }: { value: number; tone?: "accent" | "danger" | "success" | "warning"; label: string }) {
  const bg = tone === "danger" ? "bg-danger" : tone === "success" ? "bg-success" : tone === "warning" ? "bg-warning" : "bg-accent";
  const v = Math.max(0, Math.min(100, value));
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v)} className="h-2.5 overflow-hidden rounded-full bg-panel-2">
      <div className={`h-full rounded-full ${bg} transition-[width] duration-300`} style={{ width: `${v}%` }} />
    </div>
  );
}

/**
 * Шкала стадий «Загрузка → Разбор → Нарезка → Эмбеддинги → Индексация → Оценка» со счётчиками.
 * uploadPct — прогресс отправки файла браузером, пока задания ещё нет.
 */
export function StageTimeline({ job, uploadPct, uploadTotal }: { job: KJob | null; uploadPct?: number | null; uploadTotal?: string }) {
  const cur = job ? (job.status === "done" ? "done" : job.stage) : "upload";
  const curIdx = cur === "done" ? STAGES.length : Math.max(0, STAGES.findIndex((s) => s.id === cur));
  const failed = job?.status === "failed";
  const cancelled = job?.status === "cancelled";
  return (
    <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
      {STAGES.map((s, i) => {
        const state = i < curIdx ? "done" : i === curIdx ? (failed ? "failed" : cancelled ? "cancelled" : "current") : "todo";
        const key = s.counters.find((k) => job?.stage_progress?.[k]);
        const c = key ? job?.stage_progress?.[key] : undefined;
        let counter: string | null = null;
        if (s.id === "upload" && !job && typeof uploadPct === "number") counter = `${Math.floor(uploadPct)} %${uploadTotal ? ` из ${uploadTotal}` : ""}`;
        else if (s.id === "upload" && c?.total) counter = fmtBytes(c.total);
        else if (c && (c.total || c.done)) counter = c.total ? `${fmtNum(c.done ?? 0)} из ${fmtNum(c.total)} ${s.unit}` : `${fmtNum(c.done ?? 0)} ${s.unit}`;
        if (s.id === "evaluate" && key === "eval_before" && state === "current") counter = `до индексации: ${counter ?? "…"}`;
        else if (state === "done") counter = "готово";
        const box =
          state === "done"
            ? "border-success/40 bg-success-soft"
            : state === "current"
              ? "border-accent bg-accent-soft ring-2 ring-accent/15"
              : state === "failed"
                ? "border-danger bg-danger-soft"
                : state === "cancelled"
                  ? "border-warning bg-warning-soft"
                  : "border-line bg-card";
        return (
          <li key={s.id} className={`min-w-0 rounded-xl border px-3 py-2 ${box}`} aria-current={state === "current" ? "step" : undefined}>
            <div className="flex items-center gap-1.5 text-sm font-medium text-ink">
              <span
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                  state === "done" ? "bg-success text-white" : state === "current" ? "bg-accent-strong text-white" : state === "failed" ? "bg-danger-strong text-white" : state === "cancelled" ? "bg-warning text-white" : "bg-panel-2 text-muted"
                }`}
              >
                {state === "done" ? <Check className="h-3 w-3" /> : state === "failed" || state === "cancelled" ? <X className="h-3 w-3" /> : i + 1}
              </span>
              <span className="min-w-0 break-words">{s.label}</span>
            </div>
            <div className="tabular mt-0.5 min-h-[16px] break-words text-xs text-ink-2">
              {state === "failed" ? "ошибка" : state === "cancelled" ? "отменено" : counter ?? (state === "current" ? "идёт…" : "\u00a0")}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
