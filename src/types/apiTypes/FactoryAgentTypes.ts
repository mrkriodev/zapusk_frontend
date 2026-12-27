// Агент фабриканта, часть 1г-1: персональное ядро знаний — источники, факты, полнота (контракт T47, §2, §5.1, §6.3).
// Формы — по ответам api 1г-1. Agent — уже нормализованный объект (FactoryAgentApi.normalizeAgent):
// проценты сервера (0–100) переведены в доли, freshness и storage подняты наверх.

export type AgentStatus = "off" | "learning" | "ready" | "stopped" | "purging" | "purged";
export type AgentMode = "assist" | "auto";

export type SourceKind =
  | "machine_passport"
  | "certificate"
  | "tech_card"
  | "constraints"
  | "prices"
  | "template_machines"
  | "template_rates"
  | "template_constraints"
  | "history"
  | "quality"
  | "note";
export type SourceStatus = "queued" | "processing" | "active" | "failed" | "disabled" | "needs_ocr" | "removed";
export type RightsBasis = "own" | "vendor_internal";
export type ShareConsent = "none" | "aggregates" | "general_core";

export type FactType = "machine" | "material" | "constraint" | "tolerance" | "post_processing" | "inspection" | "rate" | "lead_time" | "capacity" | "history_stat";
export type FactStatus = "passport" | "confirmed" | "proposed" | "rejected" | "expired" | "superseded";

export type JobStage = "upload" | "parse" | "chunk" | "embed" | "index" | "facts" | "evaluate" | "done";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";
export type StageCounter = { done?: number; total?: number };

export type StageState = "pending" | "running" | "done" | "failed";
export type JobStageItem = { code: JobStage; label?: string; state: StageState };
export type JobRowError = { row?: number | null; message: string };

export type AgentJob = {
  id: string;
  kind: string;
  kind_label?: string;
  source_id?: string | null;
  stage: JobStage | "queued";
  stage_label?: string;
  status: JobStatus;
  status_label?: string;
  /** 0–100 */
  progress: number;
  stage_progress?: Partial<Record<string, StageCounter>>;
  /** Стадии с состоянием — от сервера */
  stages?: JobStageItem[];
  message?: string | null;
  error_code?: string | null;
  error?: string | null;
  attempts?: number;
  result?: { errors?: JobRowError[] | null; facts?: number | null; chunks?: number | null; pages?: number | null } | null;
  can_retry?: boolean;
  created_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
};

export type MissingItem = {
  code: string;
  /** Готовый текст сервера */
  text?: string | null;
  /** 2 — нужно для оценки, 1 — улучшит точность, 0 — расхождение (тоже нужно поправить) */
  weight?: number;
  /** Куда вести: паспорт, шаблон XLSX или список фактов */
  where?: "passport" | "template" | "facts" | null;
  capability_id?: string | null;
  process_code?: string | null;
  template?: "machines" | "rates" | "constraints" | null;
  fact_id?: string | null;
  count?: number | null;
  material?: string | null;
};

export type AgentMetrics = {
  /** 0–1 */
  completeness: number | null;
  coverage: number | null;
  /** «requests» — по запросам за 30 дней, «synthetic» — по тестовым заказам из паспорта */
  coverage_basis?: "requests" | "synthetic" | null;
  synthetic_orders?: number | null;
  eval_top_k?: number | null;
  conflicts?: number | null;
  computed_at?: string | null;
  hit_at_k?: number | null;
  mrr?: number | null;
  assess_accept_rate?: number | null;
  price_edit_pct?: number | null;
};

export type AgentFreshness = {
  expired?: number;
  expired_certificates: number;
  expired_rates: number;
  expiring_14d?: number;
  last_change_at: string | null;
};

/** my_permissions сервера */
export type AgentAction = "upload" | "upload_rates" | "confirm_facts" | "confirm_rates" | "view_rates" | "settings" | "stop" | "purge" | "consent" | "journal" | "probes";

export type AgentTemplate = { name: "machines" | "rates" | "constraints"; title: string; url: string; kind: SourceKind };

export type Agent = {
  org_id: string;
  id?: string | null;
  status: AgentStatus;
  status_label?: string;
  enabled: boolean;
  mode: AgentMode;
  mode_label?: string;
  auto_available?: boolean;
  kb_version: number;
  metrics: AgentMetrics;
  freshness: AgentFreshness;
  missing: MissingItem[];
  counts: {
    sources: Partial<Record<SourceStatus, number>>;
    facts: Partial<Record<FactStatus, number>>;
    chunks: number;
    facts_pending?: number;
    conflicts?: number;
  };
  storage_bytes: number;
  quota_bytes: number;
  jobs_active?: number;
  note_source_id?: string | null;
  updated_at?: string | null;
  data_purge_due_at?: string | null;
  purged_at?: string | null;
  my_role?: string | null;
  /** Права текущего сотрудника; если нет — считаем по роли в организации */
  my_permissions?: AgentAction[];
  /** Что можно сделать сейчас: upload, settings, stop, purge (с учётом статуса агента и организации) */
  available_actions?: string[];
  templates?: AgentTemplate[];
};

export type AgentSource = {
  id: string;
  kind: SourceKind;
  kind_label?: string;
  title: string;
  file_name: string | null;
  file_ext?: string | null;
  file_size: number | null;
  version: number;
  replaces_id?: string | null;
  org_file_id?: string | null;
  rights_basis: RightsBasis;
  rights_label?: string;
  status: SourceStatus;
  status_label?: string;
  status_message?: string | null;
  chunks_total: number;
  facts_total: number;
  facts_pending?: number;
  pages?: number | null;
  share_consent: ShareConsent;
  share_consent_label?: string;
  share_consent_version?: string | null;
  share_consent_at?: string | null;
  uploaded_by?: { user_id: string; name: string | null } | null;
  created_at: string;
  activated_at?: string | null;
  job?: AgentJob | null;
  file_url?: string | null;
  can_replace?: boolean;
  can_delete?: boolean;
  can_retry?: boolean;
};

export type AgentList<T> = { items: T[]; total: number; counts?: Partial<Record<string, number>> };
export type AgentNote = { text: string; source: AgentSource | null };

export type FactSourceRef = { id: string; title: string; page?: number | null; row?: number | null } | null;
export type FactConflict = { with: "passport"; field: string; passport: unknown; fact: unknown; used?: unknown } | null;

export type AgentFact = {
  id: string;
  fact_type: FactType;
  fact_type_label?: string;
  key: string;
  status: FactStatus;
  status_label?: string;
  value: Record<string, unknown>;
  unit?: string | null;
  source: FactSourceRef;
  /** Почему source=null: source_deleted | passport | manual | not_recorded (сервер после #431) */
  source_note?: { code: string; label?: string } | null;
  /** template | passport | human | model | history */
  extracted_by?: string | null;
  capability_id?: string | null;
  passport_verified?: boolean | null;
  machine_id?: string | null;
  valid_until: string | null;
  conflict?: FactConflict;
  confirmed_by?: { user_id: string; name: string | null } | string | null;
  confirmed_at?: string | null;
  rejected_reason?: string | null;
  supersedes_id?: string | null;
  created_at: string;
  editable?: boolean;
};

export type UploadSourceInput = {
  org: string;
  file: File;
  kind: SourceKind;
  title: string;
  rights_basis: RightsBasis;
  no_third_party_confidential: boolean;
};

/** Журнал действий агента (GET /agent/actions): без содержимого документов и значений ставок */
export type AgentActionEntry = {
  id: number | string;
  at: string;
  action: string;
  action_label?: string;
  mode?: string | null;
  result?: string | null;
  actor?: { user_id: string; name?: string | null } | null;
  details?: Record<string, unknown>;
};
export type AgentActionsPage = { items: AgentActionEntry[]; total: number };
