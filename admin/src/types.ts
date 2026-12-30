export type Role =
  | "superadmin"
  | "support"
  | "moderator"
  | "technologist"
  | "export_control"
  | "finance"
  | "core_engineer"
  | "agent_owner"
  | "knowledge_trainer"
  | "factory_manager";

export type AdminMe = { user_id: string; email: string; name: string | null; roles: Role[]; is_bootstrap: boolean };

export type LoginResponse =
  | { status: "totp_setup"; challenge: string; secret: string; otpauth_uri: string }
  | { status: "totp_required"; challenge: string };

export type TotpResponse = { token: string; expires_at: string; me: AdminMe };

/** /admin/stats: сервер отдаёт только блоки разделов, доступных роли (sections), остальных ключей нет. */
export type Stats = {
  sections?: ("users" | "objects" | "jobs" | "moderation" | "ideas" | "factory")[];
  users?: { total: number; new_1d: number; new_7d: number; new_30d: number; active_7d: number; blocked: number };
  anonymous_owners?: number;
  conversations?: { total: number; new_7d: number };
  cad_versions?: { total: number; new_7d: number };
  jobs?: { queued: number; running: number; failed_24h: number; done_24h: number; avg_wait_s_24h: number | null; avg_run_s_24h: number | null };
  fem_runs?: { total: number; failed_24h: number };
  registrations_by_day?: { date: string; count: number }[];
  moderation_pending?: number;
  moderation_overdue?: number;
  moderation_stop?: number;
  /* Идеи (ТЗ 12.7) */
  ideas_open?: number;
  ideas_overdue?: number;
  /** Идеи за месяц: числом или по источникам (люди / агенты) */
  ideas_month?: number | { people?: number; agents?: number; humans?: number; total?: number };
  ideas_month_people?: number;
  ideas_month_agents?: number;
  /** Доля идей с первым ответом в пределах 14 дней, 0..1 */
  ideas_replied_14d_share?: number | null;
  ideas_triage?: { share: number | null; avg_ms: number | null; drafts_exact: number; drafts_edited: number; failed: number };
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

/** Миниатюра объекта в списке «Объекты». Поля нет у старого сервера — тогда превью не показываем. */
export type ConversationPreview = { status?: string | null; url?: string | null; version?: number | null };
export type ConversationItem = ConversationShort & { owner: string; owner_email: string | null; last_job_status: string | null; preview?: ConversationPreview | null };
export type ConversationList = { total: number; items: ConversationItem[] };

/** Сборка из объектов проекта, GET /v1/admin/assemblies. `preview` нет у старого сервера. */
export type AssemblyItem = {
  preview?: ConversationPreview | null;
  id: string;
  title: string;
  project_id: string;
  project_title: string;
  author_id: string | null;
  author_email: string | null;
  parts_count: number;
  missing_count: number;
  revision: number;
  created_at: string;
  updated_at: string;
};
export type AssemblyList = { total: number; items: AssemblyItem[] };
export type AssemblyPart = {
  part_id: string;
  object_id: string | null;
  version: number | null;
  title: string | null;
  quantity: number;
  status: string;
  missing_reason: string | null;
};
export type AssemblyDetail = AssemblyItem & { description: string | null; parts: AssemblyPart[] };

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
/** Статусы FEM-прогона по контракту API (FemRun.status и FemCancelOut.status). */
export type FemStatus = "queued" | "running" | "ok" | "failed" | "timed_out" | "cancelled" | "cancelling";
export type FemRun = { id: string; version: number; status: FemStatus; created_at: string; error: string | null };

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
  /** session | api_token — действие по служебному токену */
  via?: string | null;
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
  /** Поля каталога Моделплейса (T45); у старых ревизий могут отсутствовать */
  category?: string | null;
  summary?: string | null;
  tags?: string[] | null;
  tech_specs?: TechSpecs | null;
  distribution?: Distribution | null;
  lre_label?: boolean;
  /** Облегчённое превью этой ревизии для каталога */
  lite_preview?: LitePreview | null;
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
  /** Облегчённое превью для каталога (T45) */
  lite_preview?: LitePreview | null;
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
  kind: "changes" | "reject" | "both" | "unpublish";
  text_ru: string;
  text_en: string;
  text_zh: string;
  rule_ref: string | null;
  active: boolean;
  sort: number;
};
export type ReasonList = { items: ModerationReason[] };

/* ---------- Идеи «Лампочка» (ТЗ 12.7, 12.10) ---------- */

export type IdeaStatus = "submitted" | "in_review" | "planned" | "done" | "rejected" | "merged";
export type IdeaSection = "home" | "core" | "lab" | "mplace" | "fab" | "studio" | "cabinet";
export type IdeaType = "feature" | "improvement" | "product_class" | "knowledge_source" | "other";
export type IdeaLang = "ru" | "en" | "zh";

/** Автор идеи: сервер отдаёт id (в модерации — user_id) */
export type IdeaPerson = { id?: string; user_id?: string; email: string; name?: string | null; lang?: IdeaLang | null };

export type IdeaQueueItem = {
  id: string;
  number: number;
  title: string;
  section: IdeaSection;
  type: IdeaType;
  status: IdeaStatus;
  author: IdeaPerson | null;
  submitted_by_agent: boolean;
  agent_name?: string | null;
  restricted?: boolean;
  triage?: { status: IdeaTriageStatus; flags: IdeaFlagCode[]; duplicate_number: number | null } | null;
  created_at: string;
  updated_at?: string | null;
  first_reply_due: string | null;
  first_reply_at?: string | null;
  /** Календарных дней до срока первого ответа; null после первого ответа */
  days_left?: number | null;
  overdue: boolean;
  assignee: IdeaPerson | null;
  merged_count: number;
  has_attachment: boolean;
  /** Язык автора идеи — на нём уходят уведомления */
  lang?: IdeaLang | null;
};

export type IdeaCounters = { submitted: number; in_review: number; overdue: number; mine: number; planned: number; done: number; flagged?: number };
export type IdeaList = { total: number; items: IdeaQueueItem[]; counters: IdeaCounters };

export type IdeaRef = { id: string; number: number; title: string; status: IdeaStatus; score?: number | null; created_at?: string };

export type IdeaEvent = {
  id: string | number;
  /** created | status | merge | merged_in | reply | note | claim | release */
  kind: string;
  from_status?: IdeaStatus | null;
  to_status?: IdeaStatus | null;
  reply?: string | null;
  note?: string | null;
  reason?: string | null;
  notified?: boolean;
  actor: { id?: string | null; email?: string | null; name?: string | null } | null;
  details?: Record<string, unknown> | null;
  /** событие сделал агент (support_l1) от имени ответственного */
  author_agent?: string | null;
  created_at: string;
};

export type IdeaAttachment = { name: string; mime: string; size: number; url: string; is_image?: boolean };

export type IdeaDetail = Omit<IdeaQueueItem, "has_attachment" | "triage"> & {
  triage?: IdeaTriage | null;
  triage_history?: IdeaTriage[];
  description: string;
  contact_allowed: boolean;
  page_context: Record<string, unknown> | null;
  attachment: IdeaAttachment | null;
  has_attachment?: boolean;
  planned_stage?: string | null;
  done_link?: string | null;
  merged_into?: IdeaRef | null;
  /** История без заметок */
  history: IdeaEvent[];
  replies: IdeaEvent[];
  notes: IdeaEvent[];
  similar: IdeaRef[];
  merged: IdeaRef[];
  author_other_ideas?: number;
  /** Куда этот сотрудник может перевести идею сейчас */
  allowed_statuses?: IdeaStatus[];
  can_act?: boolean;
  /** Может удалить идею (superadmin, support из сессии админки) */
  can_delete?: boolean;
  /** У сотрудника настроен TOTP — без него удалить нельзя */
  actor_totp_enabled?: boolean;
};

export type IdeaDeleteResult = { deleted: boolean; id: string; number: number; counts: Record<string, number | boolean> };

export type IdeaTemplate = {
  id: number;
  code: string;
  title_ru: string;
  /** Для какого статуса шаблон; null — для любого ответа */
  status?: IdeaStatus | "reply" | null;
  text_ru: string;
  text_en: string;
  text_zh: string;
  active: boolean;
  sort?: number;
  updated_at?: string;
};

export type IdeaNoticePreview = { lang: IdeaLang; title: string; body: string; reply: string | null };

export type IdeaFlagCode = "lrd" | "personal_data" | "hidden_instructions" | "bug_report" | "offensive";
export type IdeaTriageStatus = "pending" | "ok" | "failed" | "skipped";
export type IdeaTriage = {
  id: number;
  status: IdeaTriageStatus;
  manual: boolean;
  summary: string | null;
  suggested_section: IdeaSection | null;
  suggested_type: IdeaType | null;
  duplicates: (IdeaRef & { is_duplicate: boolean | null })[];
  duplicate_number: number | null;
  flags: { code: IdeaFlagCode; source: "rules" | "model"; detail: string }[];
  draft_reply: string | null;
  draft_lang: IdeaLang | null;
  draft_template: string | null;
  confidence: number | null;
  model: string | null;
  duration_ms: number | null;
  error: string | null;
  created_by: { id: string; email: string } | null;
  created_at: string;
};

/* ---------- Моделплейс: каталог (T45) ---------- */

export type SpecParam = { key: string; label: string; value: string | number; unit?: string | null };

export type TechSpecs = {
  material?: string | null;
  technology?: string | null;
  dims_mm?: { x: number; y: number; z: number } | null;
  mass_g?: number | null;
  volume_cm3?: number | null;
  purpose?: string | null;
  recommended_tech?: string[] | null;
  params?: SpecParam[] | null;
};

export type Distribution = {
  factory_serial_allowed: boolean;
  max_units: number | null;
  modification_allowed: boolean;
  attribution_required: boolean;
  resale_forbidden: boolean;
  territory: "world" | "ru";
  term: string;
  notes?: string | null;
};

export type LitePreview = { mesh_url: string | null; png_url: string | null; triangles: number | null; status: "ready" | "pending" | "failed" | "missing" | string };

export type MpPerson = { user_id?: string; email: string; name: string | null };
export type MpListingState = "all" | "visible" | "hidden" | "unpublished";
export type MpListing = {
  id: string;
  conversation_id?: string;
  title: string;
  author: MpPerson;
  agent_name?: string | null;
  status?: ListingStatus;
  category?: string | null;
  license: ListingLicense;
  price_rub: number;
  views: number;
  purchase_requests: number;
  published_at: string;
  lre_label?: boolean;
  export_class?: string | null;
  catalog_visible?: boolean;
  hidden_reason?: string | null;
  unpublished_at?: string | null;
  unpublish_reason_code?: string | null;
  unpublish_comment?: string | null;
  preview?: LitePreview | null;
};
export type MpListingPage = { items: MpListing[]; total: number };

export type MpRequestStatus = "new" | "contacted" | "closed" | "cancelled";
export type MpPurchaseRequest = {
  id: string;
  listing_id: string;
  listing_title: string;
  revision_id?: string;
  buyer: MpPerson;
  author?: MpPerson;
  admin_comment?: string | null;
  updated_at?: string;
  license: ListingLicense;
  units: number | null;
  comment: string | null;
  status: MpRequestStatus;
  created_at: string;
};
export type MpRequestPage = { items: MpPurchaseRequest[]; total: number };

export type MpLicense = {
  code: ListingLicense;
  title_ru: string;
  title_en: string;
  title_zh: string;
  body_ru: string;
  body_en: string;
  body_zh: string;
  version: number;
  is_draft?: boolean;
  updated_at: string;
  updated_by_email?: string | null;
};

/** Удаление пользователя суперадмином: GET /admin/users/{id}/deletion-preview */
export type UserDeletionIssue = { code: string; message: string; details?: Record<string, unknown> | null };
export type UserDeletionPreview = {
  user: { id: string; email: string; name: string | null; handle: string | null; status: string; plan: string | null };
  counts: Record<string, number | { available: number; accounts: number }>;
  kept: Record<string, number | Record<string, number>>;
  refund: { amount_kopecks: number; amount_rub?: number; items?: unknown[] } | null;
  blockers: UserDeletionIssue[];
  warnings: UserDeletionIssue[];
  basis_warnings: Record<string, string>;
  can_delete: boolean;
  notice_email: boolean;
};
export type UserDeleteBasis = "user_request" | "rules_violation";
export type UserDeleteResult = { deleted: boolean; removed: Record<string, unknown>; notified: boolean };
