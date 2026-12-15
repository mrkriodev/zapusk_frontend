import type { LaunchActualCredits } from "./CreditsTypes";
/** C4 Лаборатории (zapusk #226, docs/contracts/lab_launch_estimate.md): оценка перед «Подтвердить и запустить».
 *  Ручки только читают: кредиты не списываются и не резервируются, LLM не вызывается. */
export type LaunchBlockerCode = "missing_inputs" | "blocking_question" | "propellant_choice" | "launch_problems"
  | "pair_check_fail" | "generation_running" | "quota";

export interface LaunchBlocker {
  code: LaunchBlockerCode | string;
  /** block — запуск не идёт; warn — только предупреждение (pair_check_fail) */
  severity?: "block" | "warn" | string;
  /** Текст сервера — по-русски */
  text?: string | null;
  /** Для quota: код, который вернул бы запуск */
  reason?: string | null;
}

export interface LaunchCredits {
  min: number | null;
  max: number | null;
  /** «Будет зарезервировано» — верхняя оценка (9.2.4 п. 2) */
  reserve: number | null;
  unit?: string;
  price_list?: { version?: string | null; status?: "draft" | "approved" | string | null };
  billing_enabled?: boolean;
  charged?: boolean;
  reserved?: number;
  /** CREDITS_ESTIMATE_VISIBLE — тот же флаг, что features.credits_estimate_visible */
  visible?: boolean;
  note?: string | null;
}

export type QuotaSource = "plan" | "team" | "welcome" | "pack" | "extra";

export interface LaunchQuota {
  enforced: boolean;
  allowed: boolean;
  source: QuotaSource | string | null;
  used: number | null;
  limit: number | null;
  after: number | null;
  period_end?: string | null;
  welcome_left?: number;
  extra_left?: number;
  reason?: string | null;
  message?: string | null;
}

export interface LaunchDuration {
  p50_s: number;
  p95_s: number;
  basis: "measured_7d" | "default" | string;
  samples?: number;
  queue?: { ahead: number; wait_s: number } | null;
  level2?: { enabled: boolean; p50_s: number | null; p95_s: number | null; basis?: string; samples?: number } | null;
}

export interface LaunchEstimate {
  schema: string;
  draft_revision: number;
  dna_checksum: string | null;
  ready: boolean;
  blockers: LaunchBlocker[];
  operation: { key: "generation.assembly" | "generation.component" | string; label?: string | null };
  credits: LaunchCredits;
  quota: LaunchQuota | null;
  duration: LaunchDuration;
  computed_at?: string;
}

export interface LaunchEstimateArgs { conversationId: string; draftRevision?: number | null }

/** Паспорт C2: request.launch — «оценка → факт» (кредитов нет, пока флаг выключен) */
export interface PassportLaunch {
  estimate?: {
    operation?: string | null;
    credits?: { min?: number | null; max?: number | null; price_list?: LaunchCredits["price_list"] } | null;
    duration?: { p50_s?: number | null; p95_s?: number | null; basis?: string | null } | null;
  } | null;
  /** credits — после учёта кредитов (credits_ledger.md, раздел 5), только при credits_estimate_visible */
  actual?: { duration_s?: number | null; llm_tokens_in?: number | null; llm_tokens_out?: number | null; credits?: LaunchActualCredits | null } | null;
  dna_checksum?: string | null;
  quota_source?: string | null;
}
