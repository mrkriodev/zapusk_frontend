import { ApiError } from "./api";
import { useApi } from "./useApi";

/** Агенты платформы этапа 1 (T134, ТЗ 10.5): типы и подписи раздела «Агенты». */

export type AgentStatus = "active" | "paused" | "stopped" | "disabled";
export type AgentMode = "auto" | "prepare";
export type ActionResult = "ok" | "error" | "denied" | "blocked";
export type ActionKind = "read" | "prepare" | "execute" | "control";

export type AgentRule = { action: string; kind: Exclude<ActionKind, "control">; method: string; path: string; label: string };
export type AgentErrors = { reviewed: number; errors: number; rate: number | null; threshold: number; exceeded: boolean; pending: number; since: string };
export type AgentToken = { id: string; name: string; prefix: string; status: "active" | "expired" | "revoked"; expires_at: string; created_at: string; last_used_at: string | null; revoked_at: string | null };

export type Agent = {
  key: string;
  name: string;
  role: string;
  risk: number;
  decides: string;
  status: AgentStatus;
  status_reason: string | null;
  mode: AgentMode;
  mode_reason: string | null;
  sample_rate: number;
  owner_user_id: string | null;
  owner_email: string | null;
  errors: AgentErrors;
  actions_24h: number;
  denied_24h: number;
  last_action_at: string | null;
  tokens_active: number;
  allowlist: AgentRule[];
  not_available: string[];
  updated_at: string;
};
export type AgentDetail = Agent & { tokens: AgentToken[] };

export type AgentAction = {
  id: number;
  at: string;
  agent_key: string;
  role: string;
  token_prefix: string | null;
  actor_email: string | null;
  action: string;
  kind: ActionKind | null;
  method: string | null;
  path: string | null;
  object: string | null;
  result: ActionResult;
  http_status: number | null;
  error: string | null;
  reason: string | null;
  duration_ms: number | null;
  sampled: boolean;
  review: "ok" | "error" | null;
  review_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
};
export type ActionsPage = { items: AgentAction[]; total: number; limit: number; offset: number };
export type ReviewOut = { item: AgentAction; agent: Agent; switched_to_prepare: boolean };

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export const STATUS: Record<AgentStatus, [string, Tone]> = {
  active: ["Работает", "success"],
  paused: ["Пауза", "warning"],
  stopped: ["Остановлен", "danger"],
  disabled: ["Выключен", "neutral"],
};
export const MODE: Record<AgentMode, [string, Tone]> = {
  auto: ["Авто", "accent"],
  prepare: ["Подготовка", "warning"],
};
export const RESULT: Record<ActionResult, [string, Tone]> = {
  ok: ["Выполнено", "success"],
  error: ["Ошибка", "danger"],
  denied: ["Отказ", "danger"],
  blocked: ["Только подготовка", "warning"],
};
export const KIND: Record<ActionKind, string> = {
  read: "чтение",
  prepare: "подготовка",
  execute: "выполнение",
  control: "управление",
};
export const CONTROL: Record<string, string> = {
  "control.stop": "Остановка: токены отозваны",
  "control.pause": "Пауза",
  "control.resume": "Возобновление",
  "control.settings": "Изменены настройки",
  "control.token_issue": "Выпущен токен",
  "control.token_revoke": "Отозван токен",
  "control.prepare_only": "Автоматически: только подготовка",
};
export const ERRORS: Record<string, string> = {
  agent_forbidden: "Нет в паспорте",
  agent_prepare_only: "Режим «Подготовка»",
  agent_paused: "Агент на паузе",
  agent_stopped: "Агент остановлен",
  agent_disabled: "Агент выключен",
  agent_token_revoked: "Токен отозван",
  agent_token_expired: "Токен истёк",
  agent_unknown: "Агент не зарегистрирован",
};

export const pct = (v: number | null | undefined, digits = 1) => (v === null || v === undefined ? "—" : `${(v * 100).toFixed(digits).replace(/\.0+$/, "").replace(".", ",")} %`);

/** Стоп, пауза, возобновление, разметка — superadmin и владелец агентов; токены и порог — только superadmin. */
export const canControlAgents = (roles: readonly string[] | undefined) => !!roles?.some((r) => r === "superadmin" || r === "agent_owner");
export const canIssueAgentTokens = (roles: readonly string[] | undefined) => !!roles?.includes("superadmin");

export const errorLabel = (code: string | null) => (code ? ERRORS[code] ?? code : null);

export const apiErrorText = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.code === "agent_disabled") return "Агент выключен на этапе 1 — включение не предусмотрено";
    if (e.code === "agent_not_found") return "Агент не найден";
    if (e.code === "token_limit") return "У агента уже 3 действующих токена — отзовите один из них";
    if (e.code === "already_revoked") return "Токен уже отозван";
    if (e.code === "not_sampled") return "Действие не попало в выборку на проверку";
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
};


export function useAgentNames() {
  const { data } = useApi<{ items: Agent[] }>("/admin/agents");
  const items = data?.items ?? [];
  return { items, name: (k: string) => items.find((a) => a.key === k)?.name ?? k };
}

