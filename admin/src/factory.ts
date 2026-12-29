import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";

/* Фабрика, подшаг 1а: проверка организаций-фабрикантов (контракт T46, раздел 3.3 и 6) */

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export type OrgStatus = "draft" | "submitted" | "changes_requested" | "approved" | "rejected" | "suspended" | "closing" | "closed";
export type CheckKind = "legal_entity" | "beneficiaries" | "sanctions" | "requisites" | "documents";
export type CheckResult = "pending" | "ok" | "warning" | "fail";
export type Decision = "approve" | "changes" | "reject" | "suspend" | "unsuspend" | "close_request" | "close";
export type TechClass = "A" | "B" | "V" | "G" | "D" | "E" | "ZH";

export type AdminOrgItem = {
  id: string;
  legal_name: string;
  short_name: string | null;
  inn: string | null;
  country: string;
  city: string | null;
  status: OrgStatus;
  status_label?: string;
  submitted_at: string | null;
  due_at: string | null;
  /** рабочих дней до срока по производственному календарю; старый сервер не присылает — считаем будни */
  due_workdays_left?: number | null;
  overdue: boolean;
  processes: string[];
  members_count: number;
  orders_count: number;
  checks: Partial<Record<CheckKind, CheckResult | null>>;
  requisites_pending: boolean;
  created_at: string;
};

export type OrgFile = {
  id: string;
  kind: string;
  kind_label?: string;
  name: string;
  mime?: string;
  size: number;
  sha256?: string;
  doc_date?: string | null;
  uploaded_at: string;
  uploaded_by?: { user_id: string; name: string | null; staff: boolean } | null;
  url?: string;
  admin_url?: string;
};

export type AdminOrg = {
  id: string;
  legal_name: string;
  short_name: string | null;
  country: string;
  inn: string | null;
  ogrn: string | null;
  kpp: string | null;
  region: string | null;
  city: string | null;
  legal_address: string | null;
  actual_address: string | null;
  website: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  description: string | null;
  bank_details: { bank_name: string | null; bik: string | null; account: string | null; corr_account: string | null; masked?: boolean } | null;
  certificates?: { code: string; title: string; number: string | null; valid_until: string | null; file_id: string | null }[];
  status: OrgStatus;
  status_label?: string;
  status_reason: { code: string | null; text: string | null; comment: string | null; rule_ref: string | null; at: string | null } | null;
  rules: { accepted_version: string | null; accepted_at: string | null; current_version: string; current_accepted: boolean } | null;
  created_at: string;
  submitted_at: string | null;
  due_at: string | null;
  /** рабочих дней до срока по производственному календарю; старый сервер не присылает — считаем будни */
  due_workdays_left?: number | null;
  overdue?: boolean;
  verified_at: string | null;
  suspended_at?: string | null;
  exit_requested_at?: string | null;
  data_purge_due_at?: string | null;
  agent?: { enabled: boolean; auto_reply: boolean; offer_limit_kop: number | null; my_permissions?: string[] } | null;
  requisites_pending?: boolean;
  missing?: string[];
  files: OrgFile[];
};

export type Capability = {
  id: string;
  process_code: string;
  tech_class: TechClass;
  materials: string[];
  envelope_mm: { x: number; y: number; z: number } | null;
  params: Record<string, unknown>;
  qty_min: number | null;
  qty_max: number | null;
  lead_time_days: number | null;
  post_processing: string[];
  inspection: string[];
  package_levels: string[];
  active: boolean;
  file_ids?: string[];
  verified: boolean;
  verified_at: string | null;
};

export type OrgCheck = {
  id: string;
  kind: CheckKind;
  result: CheckResult;
  source: string | null;
  details?: Record<string, unknown>;
  comment: string | null;
  file_id: string | null;
  checked_by: { user_id: string; email: string; name: string | null } | null;
  checked_at: string;
};

export type OrgHistory = { id: number | string; at: string; action: string; action_label?: string; actor: { email: string | null; staff: boolean } | null; reason: string | null; details?: Record<string, unknown> };

export type OrgCardData = {
  org: AdminOrg;
  members: { user_id: string; email: string; name: string | null; role: "owner" | "manager" | "technologist"; role_label?: string; added_at: string }[];
  capabilities: Capability[];
  checks: OrgCheck[];
  checks_latest: Partial<Record<CheckKind, CheckResult | null>>;
  approve_blockers: string[];
  allowed_decisions: Decision[];
  allowed_checks: CheckKind[];
  history: OrgHistory[];
};

/** GET /admin/factory/orgs/{id}/deletion-preview (superadmin) */
export type OrgDeletionIssue = { code: string; message: string; details?: Record<string, unknown> | null };
export type OrgDeletionPreview = {
  org: { id: string; legal_name: string; short_name: string | null; inn: string | null; status: OrgStatus };
  confirm: { kind: "inn" | "name"; value: string };
  counts: Record<string, number>;
  kept: Record<string, number>;
  blockers: OrgDeletionIssue[];
  warnings: OrgDeletionIssue[];
  can_delete: boolean;
};
export type OrgDeleteResult = { deleted: boolean; removed: Record<string, number>; notified: number };

export type FactoryReason = { code: string; kind: "factory_changes" | "factory_reject" | "factory_suspend"; text_ru: string; text_en?: string; text_zh?: string; rule_ref: string | null; active: boolean; sort: number };

type Named = { code: string; name: string; name_en?: string };
export type Catalog = {
  processes: (Named & { tech_class: TechClass; enabled: boolean })[];
  materials: (Named & { group: string; standard: string | null })[];
  tech_classes: Named[];
  inspection: Named[];
  post_processing: Named[];
  package_levels?: Named[];
};

/* ---------- Подписи ---------- */

export const ORG_STATUS: Record<OrgStatus, [string, Tone]> = {
  draft: ["Черновик", "neutral"],
  submitted: ["На проверке", "accent"],
  changes_requested: ["Нужны исправления", "warning"],
  approved: ["Проверена", "success"],
  rejected: ["Отклонена", "danger"],
  suspended: ["Отключена", "danger"],
  closing: ["Выход запрошен", "warning"],
  closed: ["Закрыта", "neutral"],
};

export const CHECK_KIND: Record<CheckKind, { label: string; hint: string }> = {
  legal_entity: { label: "Юрлицо (ЕГРЮЛ/ЕГРИП)", hint: "Существует, действует, не в ликвидации; руководитель совпадает с выпиской" },
  beneficiaries: { label: "Бенефициары", hint: "Учредители и руководитель, доли" },
  sanctions: { label: "Санкционные списки", hint: "Списки РФ, ЕС, Великобритании и США — для оценки рисков клиента и банка" },
  requisites: { label: "Реквизиты", hint: "Банк, БИК и счёт совпадают с юрлицом" },
  documents: { label: "Документы и квалификация", hint: "Выписка не старше 30 дней, сертификаты, квалификация, доверенность" },
};
export const CHECK_KINDS = Object.keys(CHECK_KIND) as CheckKind[];

export const CHECK_RESULT: Record<CheckResult, [string, Tone]> = {
  pending: ["В работе", "neutral"],
  ok: ["Пройдена", "success"],
  warning: ["С замечанием", "warning"],
  fail: ["Не пройдена", "danger"],
};

/** Кто ставит отметку (enums.check_roles) — запасной вариант, если сервер не прислал allowed_checks */
export const CHECK_ROLES: Record<CheckKind, string[]> = {
  legal_entity: ["export_control", "superadmin"],
  beneficiaries: ["export_control", "superadmin"],
  sanctions: ["export_control", "superadmin"],
  requisites: ["export_control", "superadmin"],
  documents: ["technologist", "factory_manager", "superadmin"],
};

export const DECISION: Record<Decision, { label: string; done: string; kind: FactoryReason["kind"] | null; tone: "primary" | "secondary" | "danger" }> = {
  approve: { label: "Одобрить", done: "Организация одобрена", kind: null, tone: "primary" },
  changes: { label: "На исправления", done: "Заявка отправлена на исправления", kind: "factory_changes", tone: "secondary" },
  reject: { label: "Отклонить", done: "Заявка отклонена", kind: "factory_reject", tone: "danger" },
  suspend: { label: "Отключить", done: "Организация отключена", kind: "factory_suspend", tone: "danger" },
  unsuspend: { label: "Подключить снова", done: "Организация подключена снова", kind: null, tone: "secondary" },
  close_request: { label: "Начать выход", done: "Выход запрошен: данные будут удалены через 30 дней", kind: null, tone: "danger" },
  close: { label: "Закрыть организацию", done: "Организация закрыта", kind: null, tone: "danger" },
};

export const ROLE_LABEL: Record<string, string> = { owner: "Владелец", manager: "Менеджер", technologist: "Технолог" };

export const FILE_KIND: Record<string, string> = {
  egrul_extract: "Выписка ЕГРЮЛ/ЕГРИП",
  charter: "Устав",
  certificate: "Сертификат",
  qualification: "Квалификация",
  power_of_attorney: "Доверенность",
  other: "Другое",
};

export const CLASS_LETTER: Record<TechClass, string> = { A: "А", B: "Б", V: "В", G: "Г", D: "Д", E: "Е", ZH: "Ж" };

export const BLOCKER_LABEL = (code: string) => {
  if (code.startsWith("checks:")) {
    const k = code.slice(7) as CheckKind;
    return `Нет итоговой отметки: ${CHECK_KIND[k]?.label ?? k}`;
  }
  if (code === "capability_verified") return "Нет ни одной проверенной активной строки паспорта";
  return code;
};

export const MISSING_LABEL: Record<string, string> = {
  legal_name: "Полное наименование",
  inn: "ИНН",
  ogrn: "ОГРН / ОГРНИП",
  kpp: "КПП",
  city: "Город",
  legal_address: "Юридический адрес",
  contact_email: "Почта для связи",
  contact_phone: "Телефон",
  bank_details: "Банковские реквизиты",
  egrul_extract: "Выписка ЕГРЮЛ/ЕГРИП",
  egrul_extract_stale: "Выписка старше 30 дней",
  capability: "Строка паспорта",
  rules: "Принятие правил",
};

export const FACTORY_ERROR: Record<string, string> = {
  checks_incomplete: "Не все проверки отмечены — одобрить пока нельзя",
  invalid_status: "В текущем статусе это действие недоступно. Обновите карточку",
  comment_required: "Нужен комментарий",
  rule_ref_required: "Укажите пункт правил или закона",
  invalid_reason: "Выберите причину из справочника",
  forbidden: "Недостаточно прав для этого действия",
  org_locked: "Организация в процессе выхода или закрыта — изменения заблокированы",
};

/* ---------- Права (enums.admin_decision, 6.1) ---------- */

const has = (roles: readonly string[] | undefined, list: string[]) => !!roles?.some((r) => list.includes(r));
export const canMarkCheck = (roles: readonly string[] | undefined, kind: CheckKind) => has(roles, CHECK_ROLES[kind]);
export const canVerifyCapability = (roles: readonly string[] | undefined) => has(roles, ["technologist", "factory_manager", "superadmin"]);
/** Полные реквизиты видят export_control, finance, superadmin */
export const canSeeFullBank = (roles: readonly string[] | undefined) => has(roles, ["export_control", "finance", "superadmin"]);

/* ---------- Справочник технологий (публичный GET /factory/catalog) ---------- */

let catalog: Catalog | null = null;
let catalogPromise: Promise<Catalog | null> | null = null;
const catalogListeners = new Set<() => void>();
function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = api<Catalog>("/factory/catalog", { auth: false })
      .then((c) => {
        catalog = c;
        catalogListeners.forEach((l) => l());
        return c;
      })
      .catch(() => {
        catalogPromise = null;
        return null;
      });
  }
  return catalogPromise;
}
export function useCatalog() {
  const value = useSyncExternalStore(
    (cb) => {
      catalogListeners.add(cb);
      return () => {
        catalogListeners.delete(cb);
      };
    },
    () => catalog,
  );
  useEffect(() => {
    void loadCatalog();
  }, []);
  return value;
}
export const processName = (c: Catalog | null, code: string) => c?.processes.find((p) => p.code === code)?.name ?? code;
export const materialName = (c: Catalog | null, code: string) => c?.materials.find((p) => p.code === code)?.name ?? code;

/* ---------- Счётчик в меню: заявки на проверке ---------- */

let counts: { pending: number; overdue: number } | null = null;
const countListeners = new Set<() => void>();
let inflight = false;

export async function refreshFactoryCounts() {
  if (inflight) return;
  inflight = true;
  try {
    const [all, late] = await Promise.all([
      api<{ total: number }>("/admin/factory/orgs", { query: { status: "submitted", limit: 1 } }),
      api<{ total: number }>("/admin/factory/orgs", { query: { status: "submitted", overdue: "true", limit: 1 } }),
    ]);
    counts = { pending: all.total, overdue: late.total };
    countListeners.forEach((l) => l());
  } catch {
    /* счётчик не критичен */
  } finally {
    inflight = false;
  }
}

export function useFactoryCounts(enabled: boolean) {
  const value = useSyncExternalStore(
    (cb) => {
      countListeners.add(cb);
      return () => {
        countListeners.delete(cb);
      };
    },
    () => counts,
  );
  useEffect(() => {
    if (!enabled) return;
    void refreshFactoryCounts();
    const id = setInterval(() => void refreshFactoryCounts(), 60_000);
    return () => clearInterval(id);
  }, [enabled]);
  return enabled ? value : null;
}
