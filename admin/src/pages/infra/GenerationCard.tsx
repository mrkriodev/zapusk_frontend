import { useState } from "react";
import { useApi } from "../../useApi";
import { Badge, Button, Card, Empty, ErrorBox, Spinner, StatCard } from "../../components/ui";
import { fmtDur, fmtShare, GEN_PERIODS, timeoutTone, type GenLlmCall, type GenPeriod, type GenStep, type GenTimings } from "../../genTimings";

type Row = { key: string; label: string; code?: string | null; meta?: string | null; p50: number | null; p95: number | null; flags?: { text: string; tone: "warning" | "danger" }[] };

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
                <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <span className="min-w-0 break-words text-[13px] text-ink">{r.label}</span>
                  {r.flags?.map((f) => (
                    <Badge key={f.text} tone={f.tone}>
                      {f.text}
                    </Badge>
                  ))}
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
  meta: s.count ? `${s.count} замеров` : "нет замеров",
  p50: s.p50_ms,
  p95: s.p95_ms,
  flags: s.failed ? [{ text: `ошибок ${s.failed}`, tone: "danger" }] : [],
});

const llmRow = (c: GenLlmCall): Row => ({
  key: c.key,
  label: c.label,
  code: c.key,
  meta: [c.model, `${c.count} выз.`, c.tokens_p50 != null ? `≈${c.tokens_p50} ток.${c.tokens_out_p50 != null ? ` (ответ ${c.tokens_out_p50})` : ""}` : null, c.busy ? `ожиданий очереди ${c.busy}` : null].filter(Boolean).join(" · "),
  p50: c.p50_ms,
  p95: c.p95_ms,
  flags: [
    ...(c.timeouts ? [{ text: `таймаутов ${fmtShare(c.timeout_share_pct)}`, tone: timeoutTone(c.timeout_share_pct) ?? ("warning" as const) }] : []),
    ...((c.failed ?? 0) > c.timeouts ? [{ text: `других ошибок ${(c.failed ?? 0) - c.timeouts}`, tone: "danger" as const }] : []),
  ],
});

/** Карточка «Генерация» на сводке «Инфраструктуры» (только superadmin и core_engineer). */
export function GenerationCard({ tick }: { tick: number }) {
  const [period, setPeriod] = useState<GenPeriod>("24h");
  const res = useApi<GenTimings>(`/admin/infra/generation-timings?period=${period}`, [tick]);
  const d = res.data;
  // steps приходят в порядке выполнения (order у шагов 5 общий) — не сортируем
  const before = d ? d.llm_calls.filter((c) => c.phase !== "pipeline") : [];
  const inCalc = d ? d.llm_calls.filter((c) => c.phase === "pipeline") : [];
  const since = d?.since ? new Date(d.since).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : null;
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
              <StatCard label="Полное время" value={fmtDur(d.total.p50_ms)} sub={[
                  `p50 · p95 ${fmtDur(d.total.p95_ms)}`,
                  `генераций ${d.jobs}${d.total.count !== d.jobs ? `, успешных ${d.total.count}` : ""}`,
                  d.jobs_failed ? `с ошибкой ${d.jobs_failed}` : null,
                  d.jobs_clarified ? `уточнений ${d.jobs_clarified}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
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
            {!d.jobs && !d.llm_calls.length ? (
              <Empty>За период нет генераций с замерами{since ? ` (с ${since})` : ""}</Empty>
            ) : (
              <div className="space-y-6">
                {d.jobs ? <Bars title="Шаги pipeline" rows={d.steps.map(stepRow)} /> : <Empty>Генераций с замерами за период нет — есть только вызовы модели</Empty>}
                {before.length > 0 && <Bars title="Вызовы модели до расчёта" rows={before.map(llmRow)} />}
                {inCalc.length > 0 && <Bars title="Вызовы модели в расчёте" rows={inCalc.map(llmRow)} />}
              </div>
            )}
            {since && <p className="text-[11px] text-subtle">Замеры с {since}. p50 и p95 — percentile_cont по задачам за период; время генерации считается только по успешным.</p>}
          </div>
        )}
      </div>
    </Card>
  );
}
