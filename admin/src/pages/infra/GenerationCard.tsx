import { useState } from "react";
import { useApi } from "../../useApi";
import { Badge, Button, Card, Empty, ErrorBox, Spinner, StatCard } from "../../components/ui";
import { fmtDur, fmtShare, GEN_PERIODS, timeoutTone, type GenLlmCall, type GenPeriod, type GenStep, type GenTimings } from "../../genTimings";

type Row = { key: string; label: string; code?: string | null; meta?: string | null; p50: number | null; p95: number | null; flag?: { text: string; tone: "warning" | "danger" } | null };

/** Горизонтальная столбчатая диаграмма: p50 — сплошной столбец, p95 — светлый хвост до p95. Шкала общая на диаграмму. */
function Bars({ title, rows }: { title: string; rows: Row[] }) {
  const max = Math.max(1, ...rows.map((r) => r.p95 ?? r.p50 ?? 0));
  const w = (v: number | null) => `${v == null ? 0 : Math.max(0.5, (v / max) * 100)}%`;
  return (
    <div className="min-w-0">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="mr-auto text-[13px] font-semibold text-ink">{title}</h3>
        <span className="flex items-center gap-1.5 text-[11px] text-muted">
          <span className="inline-block h-2 w-3 rounded-sm bg-accent" /> p50
          <span className="ml-2 inline-block h-2 w-3 rounded-sm bg-accent/40" /> p95
        </span>
      </div>
      {!rows.length ? (
        <Empty>Нет замеров</Empty>
      ) : (
        <ul className="space-y-2.5" aria-label={title}>
          {rows.map((r) => (
            <li key={r.key} data-row={r.key} className="grid min-w-0 grid-cols-1 gap-1 sm:grid-cols-[minmax(0,17rem)_minmax(0,1fr)_9.5rem] sm:items-center sm:gap-3">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span className="min-w-0 break-words text-[13px] text-ink">{r.label}</span>
                  {r.flag && <Badge tone={r.flag.tone}>{r.flag.text}</Badge>}
                </div>
                {r.code && (
                  <div className="truncate font-mono text-[11px] text-subtle" title={r.code}>
                    {r.code}
                  </div>
                )}
                {r.meta && <div className="break-words text-[11px] text-muted">{r.meta}</div>}
              </div>
              <div className="relative h-3 min-w-0 overflow-hidden rounded-full bg-line/60" title={`${r.label}: p50 ${fmtDur(r.p50)}, p95 ${fmtDur(r.p95)}`}>
                <div data-q="p95" className="absolute inset-y-0 left-0 rounded-full bg-accent/40" style={{ width: w(r.p95) }} />
                <div data-q="p50" className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: w(r.p50) }} />
              </div>
              <div className="tabular whitespace-nowrap text-xs text-ink-2 sm:text-right">
                <span className="text-ink">{fmtDur(r.p50)}</span> · p95 {fmtDur(r.p95)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const stepRow = (s: GenStep): Row => ({
  key: s.key,
  label: s.label,
  meta: `${s.count} замеров`,
  p50: s.p50_ms,
  p95: s.p95_ms,
  flag: s.failed ? { text: `ошибок ${s.failed}`, tone: "danger" } : null,
});

const llmRow = (c: GenLlmCall): Row => ({
  key: c.key,
  label: c.label,
  code: c.key,
  meta: [c.model, `${c.count} выз.`, c.tokens_p50 != null ? `≈${c.tokens_p50} ток.` : null].filter(Boolean).join(" · "),
  p50: c.p50_ms,
  p95: c.p95_ms,
  flag: c.timeouts ? { text: `таймаутов ${fmtShare(c.timeout_share_pct)}`, tone: timeoutTone(c.timeout_share_pct) ?? "warning" } : null,
});

/** Карточка «Генерация» на сводке «Инфраструктуры» (только superadmin и core_engineer). */
export function GenerationCard({ tick }: { tick: number }) {
  const [period, setPeriod] = useState<GenPeriod>("24h");
  const res = useApi<GenTimings>(`/admin/infra/generation-timings?period=${period}`, [tick]);
  const d = res.data;
  const steps = d ? [...d.steps].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)) : [];
  return (
    <Card
      title="Генерация"
      actions={
        <div className="flex gap-1" role="group" aria-label="Период замеров генерации">
          {GEN_PERIODS.map((p) => (
            <Button key={p.id} size="sm" variant={p.id === period ? "primary" : "secondary"} aria-pressed={p.id === period} onClick={() => setPeriod(p.id)}>
              {p.label}
            </Button>
          ))}
        </div>
      }
    >
      <div data-testid="gen-timings">
        {res.error && !d ? (
          res.error.status === 404 ? (
            <Empty>Замеры времени генерации появятся после выкатки бэкенда (T78)</Empty>
          ) : (
            <ErrorBox error={res.error} />
          )
        ) : !d ? (
          <Spinner />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              <StatCard label="Полное время" value={fmtDur(d.total.p50_ms)} sub={`p50 · p95 ${fmtDur(d.total.p95_ms)} · генераций ${d.jobs}${d.jobs_failed ? `, с ошибкой ${d.jobs_failed}` : ""}`} />
              <StatCard label="Сообщение → начало расчёта" value={fmtDur(d.to_start.p50_ms)} sub={`p50 · p95 ${fmtDur(d.to_start.p95_ms)}`} />
              <StatCard
                label="Таймауты модели"
                value={fmtShare(d.llm_timeout_share_pct)}
                tone={timeoutTone(d.llm_timeout_share_pct)}
                sub={`${d.llm_timeouts} из ${d.llm_calls_count} вызовов`}
              />
              <div data-testid="gen-advisor-zero" className="min-w-0">
                <StatCard
                  label="Нули у советника"
                  value={fmtShare(d.advisor_zero_share_pct)}
                  sub={d.advisor_zero_share_pct == null ? "замер появится в задаче 2" : "обход на значения по умолчанию"}
                />
              </div>
            </div>
            {!d.jobs ? (
              <Empty>За период нет генераций с замерами</Empty>
            ) : (
              <div className="space-y-6">
                <Bars title="Шаги pipeline" rows={steps.map(stepRow)} />
                <Bars title="Вызовы модели до расчёта" rows={d.llm_calls.map(llmRow)} />
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
