export type Role =
  | "superadmin"
  | "support"
  | "moderator"
  | "technologist"
  | "export_control"
  | "finance"
  | "core_engineer"
  | "agent_owner";

export type AdminMe = { user_id: string; email: string; name: string | null; roles: Role[]; is_bootstrap: boolean };

export type LoginResponse =
  | { status: "totp_setup"; challenge: string; secret: string; otpauth_uri: string }
  | { status: "totp_required"; challenge: string };

export type TotpResponse = { token: string; expires_at: string; me: AdminMe };

export type Stats = {
  users: { total: number; new_1d: number; new_7d: number; new_30d: number; active_7d: number; blocked: number };
  anonymous_owners: number;
  conversations: { total: number; new_7d: number };
  cad_versions: { total: number; new_7d: number };
  jobs: { queued: number; running: number; failed_24h: number; done_24h: number; avg_wait_s_24h: number | null; avg_run_s_24h: number | null };
  fem_runs: { total: number; failed_24h: number };
  registrations_by_day: { date: string; count: number }[];
  moderation_pending?: number;
  moderation_overdue?: number;
  moderation_stop?: number;
};

export type AdminUser = {
  id: string;
  email: string;
  name: string | null;
  status: "active" | "blocked";
  created_at: string;
  last_login_at: string | null;
  conversation_count: number;
  device_count: number;
  session_count: number;
  admin_roles: Role[];
};

export type UserList = { total: number; anonymous_owners: number; items: AdminUser[] };

export type ConversationShort = { id: string; title: string | null; created_at: string; updated_at: string; message_count: number; version_count: number };

export type AdminUserDetail = AdminUser & {
  devices: { device_id_masked: string; created_at: string }[];
  sessions: { id_prefix: string; created_at: string; expires_at: string }[];
  conversations: ConversationShort[];
  blocked_reason: string | null;
  blocked_at: string | null;
  blocked_by: string | null;
  blocked_by_email?: string | null;
};

export type ConversationItem = ConversationShort & { owner: string; owner_email: string | null; last_job_status: string | null };
export type ConversationList = { total: number; items: ConversationItem[] };

export type Job = {
  id: string;
  conversation_id: string | null;
  kind: string;
  status: string;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  wait_s: number | null;
  run_s: number | null;
  error: string | null;
};
export type JobList = { total: number; items: Job[] };

export type Message = { id: string; role: string; content: string; created_at: string; cad_version: number | null };
export type Version = {
  version: number;
  created_at: string;
  params: Record<string, unknown> | null;
  generation_report: unknown;
  stl_url: string | null;
  step_url: string | null;
};
export type FemRun = { id: string; version: number; status: string; created_at: string; error: string | null };

export type ConversationDetail = {
  id: string;
  title: string | null;
  owner: string;
  owner_email: string | null;
  messages: Message[];
  versions: Version[];
  jobs: Job[];
  fem_runs: FemRun[];
};

export type Member = {
  user_id: string;
  email: string;
  name: string | null;
  roles: Role[];
  is_bootstrap: boolean;
  totp_enabled: boolean;
  added_by_email: string | null;
  created_at: string | null;
};

export type AuditItem = {
  id: number;
  at: string;
  actor_email: string | null;
  action: string;
  target_type: string | null;
  target_id: string | null;
  reason: string | null;
  details: unknown;
  ip: string | null;
};
export type AuditList = { total: number; items: AuditItem[] };

/* ---------- Модерация Моделплейса (ТЗ 12.10.1, шаг 1) ---------- */

export type ListingStatus = "pending" | "changes_requested" | "rejected" | "published" | "withdrawn" | "unpublished" | "hidden_claim";
export type ListingLicense = "personal" | "commercial" | "exclusive";
export type ListingLang = "ru" | "en" | "zh";
export type Decision = "publish" | "changes" | "reject" | "export_review";
export type ExportClass = "ordinary" | "controlled" | "lrd" | "forbidden";
export type FieldKey = "title" | "description" | "license" | "price" | "preview";

export type PersonRef = { user_id: string; email: string; name?: string | null };

export type QueueItem = {
  id: string;
  title: string;
  author: PersonRef;
  conversation_id: string;
  conversation_title?: string | null;
  version: number;
  status: ListingStatus;
  priority: boolean;
  submitted_at: string;
  due_at: string;
  overdue: boolean;
  assignee: PersonRef | null;
  revision_n: number;
  export_review: boolean;
  export_class?: ExportClass | null;
  is_update: boolean;
  /** Шаг 2: итог автопроверки текущей ревизии и коды сработавших проверок */
  autocheck_level?: AutocheckLevel | null;
  autocheck_codes?: string[];
  /** Параметры ЖРД в export_hint: заявка поднята в очереди */
  lrd_priority?: boolean;
  /** Рабочих дней до срока по производственному календарю (если сервер прислал) */
  due_workdays_left?: number | null;
};

export type QueueCounts = { pending: number; overdue: number; mine: number; stop?: number };
export type QueueList = { total: number; items: QueueItem[]; counters: QueueCounts };

export type ReasonRef = { code: string; text: string };

export type Revision = {
  id: string;
  n: number;
  version: number;
  geometry_sha256: string | null;
  title: string;
  description: string;
  license: ListingLicense;
  price_rub: number;
  lang: ListingLang;
  params: Record<string, unknown> | null;
  submitted_at: string;
  decision: Exclude<Decision, "export_review"> | null;
  reason_codes: string[];
  reasons?: ReasonRef[];
  comment: string | null;
  field_comments: Partial<Record<FieldKey, string>> | null;
  decided_by_email?: string | null;
  decided_at: string | null;
};

export type DiffField = { field: string; published: unknown; current: unknown };
export type ListingDiff = { has_published: boolean; geometry_changed: boolean; fields: DiffField[] };

export type LastDecision = {
  decision: Decision;
  reasons: ReasonRef[];
  comment: string | null;
  field_comments: Partial<Record<FieldKey, string>> | null;
  decided_at: string;
};

export type AuthorHistoryItem = {
  id: string;
  conversation_id: string;
  title: string;
  status: ListingStatus;
  submitted_at: string;
  last_decision: LastDecision | null;
};

export type ListingDetail = {
  id: string;
  conversation_id: string;
  conversation_title?: string | null;
  status: ListingStatus;
  priority: boolean;
  submitted_at: string;
  due_at: string;
  overdue: boolean;
  assignee: PersonRef | null;
  assigned_at: string | null;
  export_review: boolean;
  export_class: ExportClass | null;
  author: PersonRef;
  current: Revision;
  published: Revision | null;
  revisions: Revision[];
  diff: ListingDiff | null;
  last_decision: LastDecision | null;
  author_history: AuthorHistoryItem[];
  preview_url: string | null;
  can_decide: boolean;
  /** Шаг 2 */
  autocheck_level?: AutocheckLevel | null;
  checks?: ListingCheck[];
  similar?: SimilarListing[];
  due_workdays_left?: number | null;
  can_recheck?: boolean;
};

/* ---------- Модерация, шаг 2: автопроверка и словари ---------- */

export type AutocheckLevel = "clean" | "doubt" | "stop";

export type ListingCheck = {
  code: string;
  level: AutocheckLevel;
  message: string;
  details?: Record<string, unknown> | null;
  created_at?: string;
};

export type SimilarListing = {
  listing_id: string;
  title: string;
  author: PersonRef;
  status: ListingStatus;
  version: number;
  preview_url: string | null;
  /** Совпадение: доля 0..1, «exact» или объект с подробностями */
  match: "exact" | "shape" | number | string | Record<string, unknown> | null;
  /** Наибольшее расхождение подписи формы, % (0 для exact) */
  max_diff_pct?: number | null;
  revision_id?: string | number;
  conversation_id?: string;
};

export type TermDictionary = "prohibited" | "military" | "medical" | "trademark" | "export_lrd";

export type ModerationTerm = {
  id: string | number;
  dictionary: TermDictionary;
  term: string;
  lang: ListingLang;
  active: boolean;
  created_by: PersonRef | string | null;
  created_at: string;
};
export type TermList = { items: ModerationTerm[] } | ModerationTerm[];

export type NoticePreview = { kind: string; lang: ListingLang; title: string; body: string; link: string };

export type ModerationReason = {
  code: string;
  kind: "changes" | "reject" | "both";
  text_ru: string;
  text_en: string;
  text_zh: string;
  rule_ref: string | null;
  active: boolean;
  sort: number;
};
export type ReasonList = { items: ModerationReason[] };
