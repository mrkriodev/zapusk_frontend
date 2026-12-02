import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { useApi } from "../useApi";
import { useSession } from "../session";
import { canAccess } from "../roles";
import type { Stats } from "../types";
import { fmtDuration, fmtNum } from "../format";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "../components/ui";

function StatCard({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "warning" }) {
  const color = tone === "danger" ? "text-danger" : tone === "warning" ? "text-warning" : "text-ink";
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-card p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`tabular mt-1 text-[26px] font-semibold leading-tight tracking-tight ${color}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </div>
  );
}

function IdeasStats({ data }: { data: Stats }) {
  const m = data.ideas_month;
  const people = data.ideas_month_people ?? (typeof m === "object" && m ? (m.people ?? m.humans) : undefined);
  const agents = data.ideas_month_agents ?? (typeof m === "object" && m ? m.agents : undefined);
  const total = typeof m === "number" ? m : typeof m === "object" && m ? (m.total ?? (people ?? 0) + (agents ?? 0)) : undefined;
  const share = data.ideas_replied_14d_share;
  return (
    <div>
      <h2 className="mb-2 flex items-center gap-2 text-sm font-medium text-ink-2">
        <Link to="/ideas" className="hover:text-accent">Идеи</Link>
      </h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label="Открытых идей" value={fmtNum(data.ideas_open ?? 0)} sub="новые и на рассмотрении" />
        <StatCard label="Без ответа 14 дней" value={fmtNum(data.ideas_overdue ?? 0)} tone={data.ideas_overdue ? "danger" : undefined} sub="срок первого ответа" />
        {total !== undefined && (
          <StatCard
            label="За месяц"
            value={fmtNum(total)}
            sub={people !== undefined || agents !== undefined ? `люди: ${fmtNum(people ?? 0)} · агенты: ${fmtNum(agents ?? 0)}` : undefined}
          />
        )}
        {share !== undefined && (
          <StatCard
            label="Ответ за 14 дней"
            value={share === null ? "—" : `${Math.round(share * 100)}%`}
            tone={share !== null && share < 0.8 ? "warning" : undefined}
            sub="доля идей с ответом в срок"
          />
        )}
      </div>
      {data.ideas_triage && <div className="mt-3">
        <h3 className="mb-2 text-sm font-medium text-ink-2">Разбор агентом · за 30 дней</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
          <StatCard label="С успешным разбором" value={data.ideas_triage.share === null ? "—" : `${Math.round(data.ideas_triage.share * 100)}%`} sub="доля поданных идей" />
          <StatCard label="Среднее время разбора" value={data.ideas_triage.avg_ms === null ? "—" : `${(data.ideas_triage.avg_ms / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} с`} />
          <StatCard label="Черновиков без правки" value={fmtNum(data.ideas_triage.drafts_exact)} sub="точное совпадение с ответом" />
          <StatCard label="Черновиков с правкой" value={fmtNum(data.ideas_triage.drafts_edited)} sub="ответ отличается от черновика" />
          <StatCard label="Ошибок разбора" value={fmtNum(data.ideas_triage.failed)} tone={data.ideas_triage.failed ? "warning" : undefined} />
        </div>
      </div>}
    </div>
  );
}

const dayLabel = (iso: string) => {
  const [, m, d] = iso.split("-");
  return `${d}.${m}`;
};

/** Регистрации за 30 дней — простая SVG-гистограмма. */
function RegistrationsChart({ data }: { data: NonNullable<Stats["registrations_by_day"]> }) {
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // SVG в реальных пикселях: подписи не мельчат на телефоне
  const H = W < 500 ? 180 : 240, L = 30, R = 6, T = 12, B = 24;
  const every = W < 500 ? 7 : 5;
  const max = Math.max(1, ...data.map((d) => d.count));
  const nice = useMemo(() => {
    const raw = Math.max(1, max / 4);
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = Math.ceil(raw / mag) * mag;
    return { step, top: Math.ceil(max / step) * step };
  }, [max]);
  const plotW = W - L - R;
  const plotH = H - T - B;
  const bw = data.length ? plotW / data.length : plotW;
  const y = (v: number) => T + plotH - (v / nice.top) * plotH;
  const ticks: number[] = [];
  for (let v = 0; v <= nice.top; v += nice.step) ticks.push(v);
  const total = data.reduce((s, d) => s + d.count, 0);
  const h = hover !== null ? data[hover] : null;

  return (
    <div ref={box}>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-4 text-sm">
        <span className="text-muted">
          Всего за период: <b className="tabular font-semibold text-ink">{fmtNum(total)}</b>
        </span>
        <span className="tabular text-muted">{h ? `${dayLabel(h.date)}: ${fmtNum(h.count)}` : "\u00a0"}</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block" role="img" aria-label="Регистрации по дням за 30 дней" onMouseLeave={() => setHover(null)}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--color-line)" />
            <text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-muted)">
              {v}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const bh = (d.count / nice.top) * plotH;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)}>
              <rect x={L + i * bw} y={T} width={bw} height={plotH} fill="transparent" />
              <rect
                x={L + i * bw + bw * 0.18}
                y={T + plotH - bh}
                width={bw * 0.64}
                height={Math.max(bh, d.count ? 1 : 0)}
                rx={2}
                fill={hover === i ? "var(--color-accent-hover)" : "var(--color-accent)"}
                opacity={hover === null || hover === i ? 1 : 0.55}
              >
                <title>{`${dayLabel(d.date)}: ${d.count}`}</title>
              </rect>
              {(i % every === 0 || (i === data.length - 1 && i % every > every / 2)) && (
                <text x={L + i * bw + bw / 2} y={H - 8} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
                  {dayLabel(d.date)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Dashboard() {
  const { data, error, loading, reload } = useApi<Stats>("/admin/stats");
  // Блоки сводки — только по разделам, доступным роли (A5). /admin/stats отдаёт только их
  // (та же матрица, что canAccess); проверка роли здесь — на случай старого сервера.
  const { me } = useSession();
  const can = (s: Parameters<typeof canAccess>[1]) => canAccess(me?.roles, s);
  return (
    <>
      <PageHeader
        title="Сводка"
        subtitle="Состояние платформы на текущий момент"
        actions={
          <Button onClick={reload} disabled={loading}>
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
          </Button>
        }
      />
      {error && <ErrorBox error={error} onRetry={reload} />}
      {!data && loading && <Spinner />}
      {data && (
        <div className="space-y-6">
          {can("users") && data.users && <div>
            <h2 className="mb-2 text-sm font-medium text-ink-2">Пользователи</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatCard label="Всего" value={fmtNum(data.users.total)} />
              <StatCard label="Новых за сутки" value={fmtNum(data.users.new_1d)} />
              <StatCard label="Новых за 7 дней" value={fmtNum(data.users.new_7d)} />
              <StatCard label="Новых за 30 дней" value={fmtNum(data.users.new_30d)} />
              <StatCard label="Активны за 7 дней" value={fmtNum(data.users.active_7d)} />
              <StatCard label="Заблокировано" value={fmtNum(data.users.blocked)} tone={data.users.blocked ? "warning" : undefined} />
            </div>
          </div>}
          {can("objects") && data.conversations && data.cad_versions && data.fem_runs && <div>
            <h2 className="mb-2 text-sm font-medium text-ink-2">Объекты и расчёты</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label="Объекты (диалоги)" value={fmtNum(data.conversations.total)} sub={`+${fmtNum(data.conversations.new_7d)} за 7 дней`} />
              <StatCard label="CAD-версии" value={fmtNum(data.cad_versions.total)} sub={`+${fmtNum(data.cad_versions.new_7d)} за 7 дней`} />
              <StatCard label="FEM-расчёты" value={fmtNum(data.fem_runs.total)} sub={`ошибок за сутки: ${fmtNum(data.fem_runs.failed_24h)}`} />
              <StatCard label="Анонимные владельцы" value={fmtNum(data.anonymous_owners ?? 0)} sub="без регистрации" />
            </div>
          </div>}
          {data.jobs && <div>
            <h2 className="mb-2 text-sm font-medium text-ink-2">Очередь заданий</h2>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
              <StatCard label="В очереди" value={fmtNum(data.jobs.queued)} />
              <StatCard label="Выполняется" value={fmtNum(data.jobs.running)} />
              <StatCard label="Готово за сутки" value={fmtNum(data.jobs.done_24h)} />
              <StatCard label="Ошибок за сутки" value={fmtNum(data.jobs.failed_24h)} tone={data.jobs.failed_24h ? "danger" : undefined} />
              <StatCard label="Среднее ожидание" value={fmtDuration(data.jobs.avg_wait_s_24h)} sub="за сутки" />
              <StatCard label="Среднее выполнение" value={fmtDuration(data.jobs.avg_run_s_24h)} sub="за сутки" />
            </div>
          </div>}
          {data.moderation_pending !== undefined && can("moderation") && (
            <div>
              <h2 className="mb-2 text-sm font-medium text-ink-2">Модерация Моделплейса</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                <StatCard label="Заявок на проверке" value={fmtNum(data.moderation_pending)} />
                <StatCard label="Просрочено" value={fmtNum(data.moderation_overdue ?? 0)} tone={data.moderation_overdue ? "danger" : undefined} sub="срок — 3 рабочих дня" />
                {data.moderation_stop !== undefined && (
                  <StatCard label="Стоп по автопроверке" value={fmtNum(data.moderation_stop)} tone={data.moderation_stop ? "danger" : undefined} sub="ждут решения человека" />
                )}
              </div>
            </div>
          )}
          {data.ideas_open !== undefined && can("ideas") && <IdeasStats data={data} />}
          {can("users") && data.registrations_by_day && <Card title="Регистрации за 30 дней">
            {data.registrations_by_day?.length ? <RegistrationsChart data={data.registrations_by_day} /> : <p className="text-sm text-muted">Нет данных</p>}
          </Card>}
        </div>
      )}
    </>
  );
}
