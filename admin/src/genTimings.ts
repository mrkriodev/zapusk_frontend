/** Время по шагам генерации (T78, задача 1). GET /admin/infra/generation-timings?period=24h|7d.
 * Контракт — dev-manager/drafts/gen-timings/backend-contract.md (mrkriodev/zapusk, api/infra/gen_timings.py, схема InfraGenerationTimings). */

export type GenPeriod = "24h" | "7d";
export const GEN_PERIODS: { id: GenPeriod; label: string }[] = [
  { id: "24h", label: "24 ч" },
  { id: "7d", label: "7 дн." },
];

export type GenQuantiles = { p50_ms: number | null; p95_ms: number | null; count: number };

/** steps — всегда все 10 шагов в порядке выполнения; order у нескольких шагов общий (5), сортировать не нужно. */
export type GenStep = { key: string; label: string; order?: number; count: number; p50_ms: number | null; p95_ms: number | null; failed?: number };

export type GenLlmCall = {
  key: string;
  label: string;
  /** before_calc — до расчёта; pipeline — внутри расчёта (комментарий советника, шаг 6). */
  phase?: "before_calc" | "pipeline" | string;
  model?: string | null;
  count: number;
  p50_ms: number | null;
  p95_ms: number | null;
  timeouts: number;
  /** Все неуспешные вызовы, включая таймауты. */
  failed?: number;
  /** Попытки задания, на которые модель ответила «занято»: очередь, в count и failed не входят. */
  busy?: number;
  timeout_share_pct: number | null;
  tokens_p50?: number | null;
  tokens_out_p50?: number | null;
};

export type GenTimings = {
  period: GenPeriod;
  generated_at: string;
  since?: string | null;
  jobs: number;
  jobs_failed?: number;
  /** Остановлены уточнением параметров — это не ошибка. */
  jobs_clarified?: number;
  /** Только успешные задачи: count ≤ jobs. */
  total: GenQuantiles;
  to_start: GenQuantiles;
  llm_timeout_share_pct: number | null;
  llm_calls_count: number;
  llm_timeouts: number;
  steps: GenStep[];
  llm_calls: GenLlmCall[];
  /** Задача 2: доля нулей у советника по геометрии и обхода на значения по умолчанию. Пока null. */
  advisor_zero_share_pct?: number | null;
};

const nf1 = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 });

/** 850 мс · 4,1 с · 1 мин 24 с */
export function fmtDur(ms: number | null | undefined) {
  if (ms == null) return "—";
  // неразрывный пробел между числом и единицей: «1 мин» и «58 с» не разъезжаются по строкам
  if (ms < 1000) return `${Math.round(ms)}\u00a0мс`;
  const s = ms / 1000;
  if (s < 60) return `${nf1.format(s < 10 ? s : Math.round(s))}\u00a0с`;
  const m = Math.floor(s / 60);
  const rest = Math.round(s - m * 60);
  return rest ? `${m}\u00a0мин ${rest}\u00a0с` : `${m}\u00a0мин`;
}

export const fmtShare = (v: number | null | undefined) => (v == null ? "—" : `${nf1.format(v)} %`);

/** Таймауты модели: > 5 % — предупреждение, > 20 % — авария. */
export const timeoutTone = (v: number | null | undefined): "danger" | "warning" | undefined => (v == null ? undefined : v > 20 ? "danger" : v > 5 ? "warning" : undefined);
