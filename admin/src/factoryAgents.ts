/* Фабрика → «Агенты фабрикантов»: мониторинг только по метрикам, без содержимого (контракт T47, 5.2, 6.3).
   Формы — по ответам api (GET /admin/factory/agents, /admin/factory/agents/{org_id}). */

import type { OrgStatus } from "./factory";

/** «Агенты фабрикантов» (T47 1г-1): включены с 27.12.2026. Отдельного скрипта сборки админки в репозитории нет
    (npm run build:admin читает .env из корня), поэтому по умолчанию раздел показан; выключить — VITE_FACTORY_AGENT_ENABLED=0 */
export const FACTORY_AGENTS_ENABLED = import.meta.env.VITE_FACTORY_AGENT_ENABLED !== "0";

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export type AgentStatus = "off" | "learning" | "ready" | "stopped" | "purging" | "purged";
export type AgentMode = "assist" | "auto";
export type SourceStatus = "queued" | "processing" | "active" | "failed" | "disabled" | "needs_ocr" | "removed";
export type FactStatus = "passport" | "confirmed" | "proposed" | "rejected" | "expired" | "superseded";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";

/** Строка списка и шапка карточки — после normalizeItem (проценты сервера → доли) */
export type AgentListItem = {
  org_id: string;
  org_name: string;
  org_status: OrgStatus;
  org_status_label?: string | null;
  data_purge_due_at?: string | null;
  agent_id: string | null;
  status: AgentStatus;
  enabled: boolean;
  mode: AgentMode;
  kb_version: number;
  sources: Partial<Record<SourceStatus, number>>;
  facts: Partial<Record<FactStatus, number>>;
  chunks: number;
  completeness: number | null;
  coverage: number | null;
  hit_at_k: number | null;
  mrr: number | null;
  storage_bytes: number;
  jobs_queued: number;
  jobs_running: number;
  jobs_failed_24h: number;
  metrics_at: string | null;
  purged_at: string | null;
  updated_at: string | null;
};

/** Ответ сервера: { org{}, agent{}, sources, facts, chunks, jobs{queued, running, failed_24h} } */
type RawItem = {
  org: { id: string; name: string; status: OrgStatus; status_label?: string | null; data_purge_due_at?: string | null };
  agent: {
    id: string | null; status: AgentStatus; enabled?: boolean; mode?: AgentMode; kb_version?: number;
    completeness?: number | null; coverage?: number | null; hit_at_k?: number | null; mrr?: number | null;
    storage_bytes?: number; metrics_at?: string | null; purged_at?: string | null; updated_at?: string | null;
  } | null;
  sources?: Partial<Record<SourceStatus, number>>;
  facts?: Partial<Record<FactStatus, number>>;
  chunks?: number;
  jobs?: { queued?: number; running?: number; failed_24h?: number };
};

/** completeness и coverage приходят в процентах (0–100), hit@k и MRR — долями */
const share = (v: number | null | undefined) => (typeof v === "number" ? (v > 1 ? v / 100 : v) : null);

export function normalizeItem(r: RawItem): AgentListItem {
  const a = r.agent;
  return {
    org_id: r.org.id,
    org_name: r.org.name,
    org_status: r.org.status,
    org_status_label: r.org.status_label,
    data_purge_due_at: r.org.data_purge_due_at ?? null,
    agent_id: a?.id ?? null,
    status: a?.status ?? "off",
    enabled: !!a?.enabled,
    mode: a?.mode ?? "assist",
    kb_version: a?.kb_version ?? 0,
    sources: r.sources ?? {},
    facts: r.facts ?? {},
    chunks: r.chunks ?? 0,
    completeness: share(a?.completeness),
    coverage: share(a?.coverage),
    hit_at_k: a?.hit_at_k ?? null,
    mrr: a?.mrr ?? null,
    storage_bytes: a?.storage_bytes ?? 0,
    jobs_queued: r.jobs?.queued ?? 0,
    jobs_running: r.jobs?.running ?? 0,
    jobs_failed_24h: r.jobs?.failed_24h ?? 0,
    metrics_at: a?.metrics_at ?? null,
    purged_at: a?.purged_at ?? null,
    updated_at: a?.updated_at ?? null,
  };
}

export type AgentJob = {
  id: string;
  kind: string;
  kind_label?: string | null;
  stage: string;
  status: JobStatus;
  progress: number;
  error_code?: string | null;
  attempts?: number;
  created_at: string;
  finished_at?: string | null;
  can_retry?: boolean;
};

export type AgentAction = { id: number; at: string; action: string; action_label?: string | null; mode?: AgentMode | null; result?: string | null };

export type AgentCard = {
  item: AgentListItem;
  jobs: AgentJob[];
  actions: AgentAction[];
  worker: { alive: boolean; heartbeat_at: string | null } | null;
};

export function normalizeCard(r: RawItem & { jobs_recent?: AgentJob[]; actions?: AgentAction[]; health?: { worker?: { alive: boolean; heartbeat_at?: string | null } | null } }): AgentCard {
  const w = r.health?.worker;
  return {
    item: normalizeItem(r),
    jobs: r.jobs_recent ?? [],
    actions: r.actions ?? [],
    worker: w ? { alive: !!w.alive, heartbeat_at: w.heartbeat_at ?? null } : null,
  };
}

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
  fab_reindex: "Замена источника",
  fab_disable: "Удаление источника",
  fab_extract: "Извлечение фактов",
  fab_eval: "Проверка поиска",
  fab_purge: "Удаление данных агента",
  fab_assess: "Оценка заказа",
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
/** Коды ошибок заданий (enums.job_error_code) — без текста документа */
export const JOB_ERROR: Record<string, string> = {
  template_empty: "В шаблоне нет строк без ошибок",
  parse_error: "Не удалось разобрать файл",
  needs_ocr: "Нет текстового слоя",
  file_missing: "Файл не найден на диске",
  source_not_found: "Источник не найден",
  interrupted: "Обработчик перезапущен",
  internal: "Внутренняя ошибка",
  kind_unavailable: "Вид задания недоступен",
  qdrant_unavailable: "Хранилище поиска недоступно",
};
/** Журнал действий агента (ACTION_LABELS сервера) */
export const AGENT_ACTION: Record<string, string> = {
  enabled: "Агент включён",
  disabled: "Агент выключен",
  settings_changed: "Настройки",
  mode_changed: "Режим",
  limit_changed: "Лимит",
  stopped: "Автоответ остановлен",
  source_uploaded: "Источник загружен",
  source_linked: "Документ подключён",
  source_replaced: "Источник заменён",
  source_removed: "Источник удалён",
  note_saved: "Текст «О производстве»",
  consent_changed: "Согласие на передачу",
  fact_added: "Факт добавлен",
  fact_confirmed: "Факт подтверждён",
  fact_rejected: "Факт отклонён",
  purge_requested: "Запрошено удаление данных",
  purge_scheduled: "Удаление данных по выходу",
  purged: "Данные удалены",
  exit_stop: "Агент остановлен: выход из платформы",
};
/** Задание в очереди с кодом ошибки — ждёт (например, хранилище поиска), а не упало */
export const isWaitingJob = (j: AgentJob) => j.status === "queued" && !!j.error_code;

type Roles = readonly string[] | undefined;
const has = (roles: Roles, ...r: string[]) => !!roles?.some((x) => r.includes(x));
/** Действия — как на сервере (ACT_ROLES): менеджер Фабрики, технолог, superadmin; удаление данных — только superadmin */
export const canRetryAgentJob = (roles: Roles) => has(roles, "superadmin", "factory_manager", "technologist");
export const canPurgeAgent = (roles: Roles) => has(roles, "superadmin");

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
