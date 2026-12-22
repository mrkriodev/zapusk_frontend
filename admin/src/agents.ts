import { useEffect, useState } from "react";
import { ApiError } from "./api";
import { useApi } from "./useApi";
import type { RunnerOut } from "./runners";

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
  paused: ["На паузе", "warning"],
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


/** Список агентов меняется редко: журнал и разметка берут имена из кэша на 60 с (без лишнего GET /admin/agents при смене вкладки). */
const NAMES_TTL = 60_000;
let namesCache: { items: Agent[]; at: number } | null = null;
export const rememberAgents = (items: Agent[]) => {
  namesCache = { items, at: Date.now() };
};

export function useAgentNames() {
  const [fresh] = useState(() => !!namesCache && Date.now() - namesCache.at < NAMES_TTL);
  const { data } = useApi<{ items: Agent[] }>(fresh ? null : "/admin/agents");
  useEffect(() => {
    if (data) rememberAgents(data.items);
  }, [data]);
  const items = data?.items ?? namesCache?.items ?? [];
  return { items, name: (k: string) => items.find((a) => a.key === k)?.name ?? k };
}

/** Понятное состояние агента одной плашкой + пояснения: статус, режим, флаг и токен исполнителя. */
export type AgentState = { label: string; tone: Tone; hints: string[]; attention: boolean };

/** Режим по паспорту (default_mode в api/agents.py PASSPORTS). В ответе /admin/agents его пока нет —
 *  берём default_mode, если бэкенд начнёт его отдавать, иначе эту таблицу. */
export const PASSPORT_MODE: Record<string, AgentMode> = {
  lab_engineer: "auto",
  knowledge_analyst: "prepare",
  support_l1: "auto",
  export_control: "prepare",
};

/** Подпись «кто решает» под названием: текст паспорта, пока режим совпадает с паспортным.
 *  Если режим переключили (паспорт — «Подготовка», сейчас «Авто», или наоборот), подпись по текущему
 *  режиму, чтобы не спорить с бейджем. Паспортный режим неизвестен — подпись паспорта как есть. */
export function decidesLabel(a: Pick<Agent, "key" | "mode" | "decides"> & { default_mode?: AgentMode | null }): string {
  const passport = a.default_mode ?? PASSPORT_MODE[a.key];
  if (!passport || passport === a.mode) return a.decides;
  return a.mode === "auto" ? "действует сам по паспорту" : "готовит, решает человек";
}

export function agentState(a: Agent, r?: RunnerOut | null): AgentState {
  const [label, tone] = STATUS[a.status] ?? [a.status, "neutral" as const];
  const hints: string[] = [];
  if (a.status === "disabled") hints.push(a.status_reason || "не используется на этапе 1");
  else if (a.status !== "active") {
    if (a.status_reason) hints.push(a.status_reason);
  } else {
    if (a.mode === "prepare") hints.push(a.errors.exceeded ? "порог ошибок превышен — только подготовка" : "только подготовка: решает человек");
    if (r && !r.flag.enabled) hints.push("запуски выключены на сервере");
    else if (r && r.token_configured === false) hints.push("нет токена на сервере — запуски пропускаются");
  }
  return { label, tone, hints, attention: hasErrors(a, r) };
}

/** Ошибки за 24 ч: ошибки запусков исполнителя + отказы по паспорту; превышенный порог — тоже «с ошибками». */
export const errors24h = (a: Agent, r?: RunnerOut | null) => (r?.errors_24h ?? 0) + a.denied_24h;
export const hasErrors = (a: Agent, r?: RunnerOut | null) => a.status !== "disabled" && (errors24h(a, r) > 0 || a.errors.exceeded);

/** «5 мин назад», «3 ч назад», иначе дата и время. */
export function fmtAgo(v: string | null | undefined, now = Date.now()) {
  if (!v) return "—";
  const t = Date.parse(v);
  if (Number.isNaN(t)) return "—";
  const m = Math.round((now - t) / 60000);
  if (m < 1 && m > -1) return "только что";
  if (m < 0) {
    const f = -m;
    return f < 60 ? `через ${f} мин` : f < 60 * 24 ? `через ${Math.round(f / 60)} ч` : new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(t);
  }
  if (m < 60) return `${m} мин назад`;
  if (m < 60 * 24) return `${Math.floor(m / 60)} ч назад`;
  const d = Math.floor(m / 60 / 24);
  return d < 7 ? `${d} дн. назад` : new Intl.DateTimeFormat("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" }).format(t);
}
