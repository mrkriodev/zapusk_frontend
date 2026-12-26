// Агент фабриканта, часть 1г-1: персональное ядро знаний — источники, факты, полнота (контракт T47, §2, §5.1, §6.3).
// Формы предварительные (до drafts/factory-agent-1g1-api-shapes.json); поля, которых может не быть, — необязательные.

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
  | "note"
  | "org_file_link";
export type SourceStatus = "queued" | "processing" | "active" | "failed" | "disabled" | "needs_ocr" | "removed";
export type RightsBasis = "own" | "vendor_internal";
export type ShareConsent = "none" | "aggregates" | "general_core";

export type FactType = "machine" | "material" | "constraint" | "tolerance" | "post_processing" | "inspection" | "rate" | "lead_time" | "capacity" | "history_stat";
export type FactStatus = "passport" | "confirmed" | "proposed" | "rejected" | "expired" | "superseded";

export type JobStage = "upload" | "parse" | "chunk" | "embed" | "index" | "facts" | "evaluate" | "done";
export type JobStatus = "queued" | "running" | "done" | "failed" | "cancelled";
export type StageCounter = { done?: number; total?: number };

export type AgentJob = {
  id: string;
  kind: string;
  source_id?: string | null;
  stage: JobStage;
  status: JobStatus;
  /** 0–100 */
  progress: number;
  stage_progress?: Partial<Record<string, StageCounter>>;
  error_code?: string | null;
  error?: string | null;
  created_at?: string;
  started_at?: string | null;
  finished_at?: string | null;
};

export type MissingItem = {
  code: string;
  /** Готовый текст сервера, если код нам неизвестен */
  text?: string | null;
  severity?: "required" | "recommended";
  /** Куда вести: поле паспорта, шаблон XLSX или список фактов */
  target?: "passport" | "template" | "facts" | "sources" | null;
  capability_id?: string | null;
  process_code?: string | null;
  machine?: string | null;
  material?: string | null;
  field?: string | null;
  template?: "machines" | "rates" | "constraints" | null;
  count?: number | null;
};

export type AgentMetrics = {
  /** 0–1 */
  completeness: number | null;
  coverage: number | null;
  /** «requests» — по запросам за 30 дней, «synthetic» — по тестовым заказам из паспорта */
  coverage_basis?: "requests" | "synthetic" | null;
  hit_at_k?: number | null;
  mrr?: number | null;
  assess_accept_rate?: number | null;
  price_edit_pct?: number | null;
};

export type AgentFreshness = {
  expired_certificates: number;
  expired_rates: number;
  expiring_14d?: number;
  last_change_at: string | null;
};

export type AgentAction = "toggle" | "upload" | "upload_rates" | "confirm" | "confirm_rates" | "view_rates" | "consent" | "purge";

export type Agent = {
  org_id: string;
  id?: string | null;
  status: AgentStatus;
  enabled: boolean;
  mode: AgentMode;
  kb_version: number;
  metrics: AgentMetrics;
  freshness: AgentFreshness;
  completeness_by_capability?: { capability_id: string; process_code: string; tech_class?: string; completeness: number | null }[];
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
  enabled_at?: string | null;
  updated_at?: string | null;
  data_purge_due_at?: string | null;
  /** Права текущего сотрудника; если нет — считаем по роли в организации */
  my_permissions?: AgentAction[];
};

export type AgentSource = {
  id: string;
  kind: SourceKind;
  title: string;
  file_name: string | null;
  file_ext?: string | null;
  file_size: number | null;
  version: number;
  replaces_id?: string | null;
  rights_basis: RightsBasis;
  status: SourceStatus;
  status_message?: string | null;
  chunks_total: number;
  facts_total: number;
  facts_pending?: number;
  pages?: number | null;
  share_consent: ShareConsent;
  share_consent_at?: string | null;
  uploaded_by?: { user_id: string; name: string | null } | null;
  created_at: string;
  activated_at?: string | null;
  job?: AgentJob | null;
};

export type FactSourceRef = { id: string; title: string; page?: number | null } | null;
export type FactConflict = { with: "passport"; field: string; passport: unknown; fact: unknown } | null;

export type AgentFact = {
  id: string;
  fact_type: FactType;
  key: string;
  status: FactStatus;
  value: Record<string, unknown>;
  unit?: string | null;
  source: FactSourceRef;
  extracted_by?: "template" | "passport" | "human" | "history" | string | null;
  machine_id?: string | null;
  valid_until: string | null;
  conflict?: FactConflict;
  confirmed_by?: { user_id: string; name: string | null } | string | null;
  confirmed_at?: string | null;
  created_at: string;
};

export type UploadSourceInput = {
  org: string;
  file: File;
  kind: SourceKind;
  title: string;
  rights_basis: RightsBasis;
  no_third_party_confidential: boolean;
};
