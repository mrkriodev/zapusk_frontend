// Фабрика, подшаг 1а: организации-фабриканты, сотрудники, паспорт возможностей (контракт T46, разделы 2.1, 2.2, 3, 5, 7.3)

export type OrgStatus = "draft" | "submitted" | "changes_requested" | "approved" | "rejected" | "suspended" | "closing" | "closed";
export type OrgRole = "owner" | "manager" | "technologist";
/** Классы технологий А–Ж (7.8): коды латиницей, в интерфейсе — кириллица */
export type TechClass = "A" | "B" | "V" | "G" | "D" | "E" | "ZH";
export type OrgFileKind = "egrul_extract" | "charter" | "certificate" | "qualification" | "power_of_attorney" | "other";

export type BankDetails = {
  bank_name: string | null;
  bik: string | null;
  account: string | null;
  corr_account: string | null;
  /** Сервер прислал маску (не владелец): показываем как есть */
  masked?: boolean;
};

export type OrgFile = {
  id: string;
  kind: OrgFileKind;
  kind_label?: string;
  name: string;
  mime?: string;
  size: number;
  /** Дата документа (для выписки ЕГРЮЛ — обязательна, не старше 30 дней) */
  doc_date?: string | null;
  uploaded_at: string;
  uploaded_by?: { user_id: string; name: string | null; staff: boolean } | null;
  url?: string;
};

export type OrgRequisites = {
  legal_name: string;
  short_name: string | null;
  country: string;
  region: string | null;
  city: string | null;
  inn: string | null;
  ogrn: string | null;
  kpp: string | null;
  legal_address: string | null;
  actual_address: string | null;
  website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  description: string | null;
};

/** Ответ POST /factory/requisites */
export type InnRequisites = {
  found: boolean;
  kind: "company" | "entrepreneur";
  registry: "ЕГРЮЛ" | "ЕГРИП";
  fields: Partial<Record<"legal_name" | "short_name" | "ogrn" | "kpp" | "region" | "city" | "legal_address" | "contact_email" | "contact_phone" | "website", string | null>>;
  warnings: ("inactive" | "address_unreliable")[];
  ended_at: string | null;
};

export type OrgAction = "edit" | "edit_bank" | "upload_files" | "delete_files" | "accept_rules" | "submit" | "invite" | "manage_members" | "edit_capabilities" | "leave";

export type StatusReason = { code: string | null; text: string | null; comment: string | null; rule_ref: string | null; at: string | null };
export type OrgRules = { accepted_version: string | null; accepted_at: string | null; accepted_by?: string | null; current_version: string; current_accepted: boolean };

export type Certificate = { code: string; title: string; number: string | null; valid_until: string | null; file_id: string | null };

export type Org = OrgRequisites & {
  id: string;
  kind: "manufacturer";
  status: OrgStatus;
  status_label?: string;
  status_reason: StatusReason | null;
  bank_details: BankDetails | null;
  certificates?: Certificate[];
  /** Новые реквизиты проверенной организации ждут проверки */
  requisites_pending?: boolean;
  rules: OrgRules | null;
  submitted_at: string | null;
  due_at: string | null;
  overdue?: boolean;
  verified_at: string | null;
  suspended_at?: string | null;
  /** Выход запрошен (closing) и срок удаления данных (+30 дней) */
  exit_requested_at?: string | null;
  data_purge_due_at?: string | null;
  /** Задел под агента фабриканта (1г); в 1а всегда enabled=false */
  agent?: { enabled: boolean; auto_reply: boolean; offer_limit_kop: number | null; my_permissions: string[] } | null;
  created_at: string;
  updated_at: string;
  my_role: OrgRole;
  available_actions: OrgAction[];
  /** Чего не хватает для отправки на проверку */
  missing: string[];
  files: OrgFile[];
  members: OrgMember[];
  invites: OrgInvite[];
  capabilities_count?: number;
};

export type MyOrg = { id: string; short_name: string | null; legal_name?: string; status: OrgStatus; status_label?: string; my_role: OrgRole };

export type OrgMember = { user_id: string; email: string; name: string | null; role: OrgRole; role_label?: string; added_at: string; is_me?: boolean };
export type OrgInvite = { id: string; email: string; role: OrgRole; status: "pending" | "accepted" | "revoked" | "expired"; created_at: string; expires_at: string };
export type MembersResponse = { items: OrgMember[] };
export type InviteInfo = { org: { id: string; short_name: string | null; status: OrgStatus }; role: OrgRole; email: string; expires_at: string; email_matches: boolean };

export type Envelope = { x: number; y: number; z: number };

export type Capability = {
  id: string;
  org_id?: string;
  process_code: string;
  tech_class: TechClass;
  materials: string[];
  envelope_mm: Envelope | null;
  params: Record<string, unknown>;
  qty_min: number | null;
  qty_max: number | null;
  lead_time_days: number | null;
  post_processing: string[];
  inspection: string[];
  package_levels: string[];
  quote_mode?: string;
  active: boolean;
  file_ids?: string[];
  verified: boolean;
  verified_at: string | null;
  updated_at?: string;
};

export type CapabilityInput = Omit<Capability, "id" | "org_id" | "tech_class" | "verified" | "verified_at" | "updated_at" | "quote_mode">;

type Named = { code: string; name: string; name_en?: string };
export type CatalogProcess = Named & { tech_class: TechClass; wave: number; quote_mode: string; enabled: boolean };
export type CatalogMaterial = Named & { group: string; standard: string | null; russia_only: boolean; enabled?: boolean };
export type FactoryCatalog = {
  processes: CatalogProcess[];
  materials: CatalogMaterial[];
  tech_classes: Named[];
  inspection: Named[];
  post_processing: Named[];
  package_levels?: Named[];
  org_file_kinds?: Named[];
  rules?: { version: string; title?: string; url?: string | null } | null;
};
