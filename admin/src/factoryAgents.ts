/* Фабрика → «Агенты фабрикантов»: мониторинг только по метрикам, без содержимого (контракт T47, 5.2, 6.3).
   Формы предварительные — до drafts/factory-agent-1g1-api-shapes.json. */

import type { OrgStatus } from "./factory";

/** «Агенты фабрикантов» скрыты флагом, пока не пройдёт ревью (T47 1г-1) */
export const FACTORY_AGENTS_ENABLED = import.meta.env.VITE_FACTORY_AGENT_ENABLED === "1";

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export type AgentStatus = "off" | "learning" | "ready" | "stopped" | "purging" | "purged";
export type AgentMode = "assist" | "auto";
export type SourceStatus = "queued" | "processing" | "active" | "failed" | "disabled" | "needs_ocr" | "removed";
export type FactStatus = "passport" | "confirmed" | "proposed" | "rejected" | "expired" | "superseded";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

export type AgentListItem = {
  org_id: string;
  org_name: string;
  org_inn?: string | null;
  org_status: OrgStatus;
  agent_id: string | null;
  status: AgentStatus;
  mode: AgentMode;
  kb_version: number;
  sources: Partial<Record<SourceStatus, number>>;
  facts: Partial<Record<FactStatus, number>>;
  chunks: number;
  completeness: number | null;
  coverage: number | null;
  hit_at_k: number | null;
  mrr: number | null;
  assessments_7d?: number;
  assessments_30d?: number;
  auto_offers_7d?: number;
  auto_blocked_7d?: number;
  jobs_queued: number;
  jobs_failed_24h: number;
  last_error_code?: string | null;
  storage_bytes: number;
  quota_bytes: number;
  updated_at: string | null;
};

export type HealthPart = { ok: boolean; latency_ms?: number | null; error_code?: string | null; checked_at?: string | null };
export type AgentsHealth = {
  ollama: HealthPart & { models?: string[]; model_loaded?: boolean };
  qdrant: HealthPart & { collections?: number };
  worker: HealthPart & { heartbeat_at?: string | null; queued?: number; running?: number };
  totals?: { agents_active: number; jobs_failed_24h: number; auto_blocked_24h?: number; storage_bytes: number; total_quota_bytes?: number };
  checked_at: string;
};

export type AgentJob = {
  id: string;
  kind: string;
  source_id?: string | null;
  stage: string;
  status: JobStatus;
  progress: number;
  error_code?: string | null;
  attempts?: number;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
};

export type AgentCard = {
  org: { id: string; legal_name: string; short_name: string | null; inn: string | null; status: OrgStatus; data_purge_due_at?: string | null };
  agent: AgentListItem & {
    enabled: boolean;
    enabled_at?: string | null;
    freshness?: { expired_certificates: number; expired_rates: number; last_change_at: string | null };
    missing_count?: number;
    llm_24h?: { calls: number; seconds: number; errors: number };
    auto_paused?: { at: string; reason: string | null } | null;
  };
  jobs: AgentJob[];
};

export const AGENT_STATUS: Record<AgentStatus, [string, Tone]> = {
  off: ["Выключен", "neutral"],
  learning: ["Обучается", "accent"],
  ready: ["Готов", "success"],
  stopped: ["Остановлен", "warning"],
  purging: ["Удаляем данные", "danger"],
  purged: ["Данные удалены", "neutral"],
};
export const AGENT_MODE: Record<AgentMode, string> = { assist: "Подсказка", auto: "Автоответ" };

export const JOB_KIND: Record<string, string> = {
  fab_ingest: "Обработка источника",
  fab_reindex: "Переиндексация",
  fab_disable: "Отключение источника",
  fab_extract: "Извлечение фактов",
  fab_eval: "Качество поиска",
  fab_purge: "Удаление данных",
  fab_assess: "Оценка запроса",
  fab_precheck: "Предпроверка",
  fab_history: "История заказов",
};
export const JOB_STAGE: Record<string, string> = {
  queued: "В очереди",
  upload: "Загрузка",
  parse: "Разбор",
  chunk: "Нарезка",
  embed: "Эмбеддинги",
  index: "Индексация",
  facts: "Факты",
  evaluate: "Оценка",
  done: "Готово",
};
/** Коды ошибок заданий — без текста документа */
export const JOB_ERROR: Record<string, string> = {
  parse_failed: "Не удалось разобрать файл",
  no_text: "Нет текстового слоя",
  template_invalid: "Шаблон не разобран",
  embed_failed: "Ошибка эмбеддера",
  qdrant_unavailable: "Qdrant недоступен",
  ollama_timeout: "Таймаут модели",
  ollama_unavailable: "Ollama недоступна",
  disk_low: "Мало места на диске",
  org_quota: "Квота организации",
  worker_lost: "Обработчик перезапущен",
};

type Roles = readonly string[] | undefined;
const has = (roles: Roles, ...r: string[]) => !!roles?.some((x) => r.includes(x));
/** Список агентов и карточка — менеджер Фабрики, технолог, superadmin; инженер ядра — только здоровье */
export const canSeeAgents = (roles: Roles) => has(roles, "superadmin", "factory_manager", "technologist");
export const canRetryAgentJob = (roles: Roles) => has(roles, "superadmin", "factory_manager");

export const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`);
export const metric = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
export function fmtBytes(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} Б`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} КБ`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
  return `${(n / 1024 ** 3).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} ГБ`;
}
export const sum = (r: Partial<Record<string, number>> | undefined, keys?: string[]) =>
  Object.entries(r ?? {}).reduce((a, [k, v]) => a + (!keys || keys.includes(k) ? (v ?? 0) : 0), 0);
