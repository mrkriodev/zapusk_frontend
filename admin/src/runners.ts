import { ApiError } from "./api";
import type { AgentMode, AgentStatus } from "./agents";
import type { Collect } from "./collect";

/**
 * Исполнители агентов этапа 1 (T147): support_l1, knowledge_analyst, lab_engineer.
 * Контракт: GET /admin/agents/runners, /admin/agents/{key}/runner, /admin/agents/knowledge_analyst/reports/latest.
 * Только просмотр: флаги включаются на сервере.
 */

export type RunStatus = "running" | "ok" | "error" | "skipped";
export type RunTrigger = "schedule" | "manual" | "event";
export type RunError = { code: string; message: string };

export type RunOut = {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: RunStatus;
  trigger: RunTrigger;
  actions: number;
  errors: number;
  summary: string | null;
  error: RunError | null;
  skipped_reason: string | null;
  /** T201: раздел «Сбор» у knowledge_analyst (details.collect); бэкенд может отдать полем или в details */
  collect?: Collect | null;
  details?: { collect?: Collect | null } | null;
};

/** Флаг задаётся в env сервера (AGENT_*_ENABLED), из админки не переключается */
export type RunnerFlag = { name: string; enabled: boolean };

export type RunnerOut = {
  agent_key: string;
  name: string;
  flag: RunnerFlag;
  agent_status: AgentStatus;
  mode: AgentMode;
  schedule: string | null;
  last_run: RunOut | null;
  next_run_at: string | null;
  runs_24h: number;
  actions_24h: number;
  errors_24h: number;
  last_error: (RunError & { at: string }) | null;
  /** токен агента задан в env сервера (нет — запуски пропускаются с token_missing) */
  token_configured?: boolean;
};
export type RunnerDetail = RunnerOut & { runs: RunOut[] };

export type ReportPriority = "high" | "medium" | "low";
export type ReportItem = { topic: string; priority: ReportPriority; reason: string; count: number; examples: string[]; suggested_sources: { title: string; url: string | null }[] };
export type ReportOut = {
  id: string;
  status: "draft" | "reviewed";
  run_id: string | null;
  created_at: string;
  period_from: string;
  period_to: string;
  questions_total: number;
  unanswered: number;
  items: ReportItem[];
  /** источники, которые не находятся по своим же контрольным вопросам */
  sources_missing: { source_id: string; title: string; probes_total: number; probes_missed: number }[];
  unanswered_by_domain: Record<string, { total: number; empty: number }>;
  /** T201: раздел «Сбор»; null — флаг AGENT_KNOWLEDGE_ANALYST_COLLECT выключен */
  collect?: Collect | null;
};

/** Замечания lab_engineer к генерации: generation_report.agent_review версии */
export type AgentReview = {
  agent: string;
  at: string;
  status: "ok" | "warnings" | "errors";
  notes: { code: string; severity: "info" | "warning" | "error"; message: string; values?: Record<string, unknown> | null }[];
  comment?: string | null;
  /** всегда true: замечания и comment пишет модель */
  machine_generated?: boolean;
  run_id?: string | null;
};

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export const RUN_STATUS: Record<RunStatus, [string, Tone]> = {
  running: ["Идёт", "accent"],
  ok: ["Успешно", "success"],
  error: ["Ошибка", "danger"],
  skipped: ["Пропущен", "neutral"],
};
export const TRIGGER: Record<RunTrigger, string> = { schedule: "по расписанию", manual: "вручную", event: "по событию" };
export const PRIORITY: Record<ReportPriority, [string, Tone]> = { high: ["Высокий", "danger"], medium: ["Средний", "warning"], low: ["Низкий", "neutral"] };
export const SKIPPED: Record<string, string> = {
  flag_off: "флаг выключен",
  agent_paused: "агент на паузе",
  agent_stopped: "агент остановлен",
  agent_disabled: "агент выключен",
  token_missing: "нет токена агента",
  prep_mode: "агент в режиме «Подготовка»",
  busy: "предыдущий запуск ещё идёт",
};
export const skippedLabel = (r: string | null) => (r ? SKIPPED[r] ?? r : null);



export const REPORT_AGENT = "knowledge_analyst";

/** Длительность запуска «2 мин 14 с» */
export function runDuration(r: RunOut) {
  if (!r.finished_at) return null;
  const s = Math.max(0, Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 1000));
  if (s < 60) return `${s} с`;
  const m = Math.floor(s / 60);
  return s % 60 ? `${m} мин ${s % 60} с` : `${m} мин`;
}

export const runnerErrorText = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.code === "runner_not_found") return "У этого агента нет исполнителя";
    if (e.code === "forbidden" || e.status === 403) return "Нет прав на это действие";
    if (e.code === "report_not_found") return "Отчёта ещё нет: аналитик пока не запускался или флаг выключен";
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
};

/** Ссылка из отчёта модели: в href только http(s), остальное (javascript:, data: и т. п.) — текстом */
export function safeHref(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === "http:" || u.protocol === "https:" ? u.href : null;
  } catch {
    return null;
  }
}
