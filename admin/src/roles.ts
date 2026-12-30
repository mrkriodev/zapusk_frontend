import type { Role } from "./types";

export const ROLES: { id: Role; label: string }[] = [
  { id: "superadmin", label: "Суперадминистратор" },
  { id: "support", label: "Поддержка" },
  { id: "moderator", label: "Модератор Моделплейса" },
  { id: "factory_manager", label: "Менеджер Фабрики" },
  { id: "technologist", label: "Технолог Фабрики" },
  { id: "export_control", label: "Экспортный контроль и комплаенс" },
  { id: "finance", label: "Финансовый контролёр" },
  { id: "core_engineer", label: "Инженер ядра" },
  { id: "knowledge_trainer", label: "Обучение ядра знаний" },
  { id: "agent_owner", label: "Владелец агентов" },
];

export const roleLabel = (r: string) => ROLES.find((x) => x.id === r)?.label ?? r;

export type Section = "dashboard" | "users" | "objects" | "jobs" | "members" | "audit" | "moderation" | "reasons" | "terms" | "ideas" | "idea_templates" | "knowledge" | "modelplace" | "factory" | "infra" | "infra_details" | "agents" | "analyst_report" | "updates" | "billing" | "credits" | "factory_agents" | "spravochnik_drafts";

/** Права этапа 1 — по контракту API. */
const ACCESS: Record<Section, Role[] | "any"> = {
  dashboard: "any",
  jobs: "any",
  users: ["superadmin", "support"],
  objects: ["superadmin", "support"],
  members: ["superadmin"],
  audit: ["superadmin"],
  // Модерация Моделплейса (12.10.1): support — только чтение
  moderation: ["superadmin", "moderator", "export_control", "support"],
  reasons: ["superadmin"],
  // Словари автопроверки (шаг 2): читают роли модерации, редактирует только superadmin
  terms: ["superadmin", "moderator", "export_control", "support"],
  // Идеи «Лампочка» (12.7): обрабатывают support и superadmin; итоговые статусы — только superadmin
  ideas: ["superadmin", "support"],
  // Шаблоны ответов: support читает, редактирует superadmin
  idea_templates: ["superadmin", "support"],
  // Ядро знаний (модуль 3): мониторинг — трейнер, инженер ядра и superadmin; права на действия — в knowledge.ts
  knowledge: ["superadmin", "knowledge_trainer", "core_engineer"],
  // Черновики Справочника (T230): видят ещё и владельцы агентов; собрать, решить и выгрузить — в spravochnikDrafts.ts
  spravochnik_drafts: ["superadmin", "agent_owner", "core_engineer", "knowledge_trainer"],
  // Фабрика, подшаг 1а: проверка фабрикантов; права на отметки и решения — в factory.ts
  factory: ["superadmin", "factory_manager", "technologist", "export_control", "finance"],
  // Агенты фабрикантов (T47, 5.2): метрики без содержимого; инженер ядра — только здоровье сервисов
  factory_agents: ["superadmin", "factory_manager", "technologist", "core_engineer"],
  // Каталог Моделплейса (T45): support — только чтение; тексты лицензий правит superadmin
  modelplace: ["superadmin", "moderator", "support"],
  // Инфраструктура: superadmin и core_engineer видят всё, support — только общий статус и внешние проверки (детали — в infra.ts)
  infra: ["superadmin", "core_engineer", "support"],
  infra_details: ["superadmin", "core_engineer"],
  // Агенты платформы этапа 1 (T134): статус, журнал, разметка, стоп и пауза — superadmin и владелец агентов
  agents: ["superadmin", "agent_owner"],
  // Отчёт knowledge_analyst «что добавить» (T147): только эта страница, раздел «Агенты» целиком не открывается
  analyst_report: ["superadmin", "core_engineer", "knowledge_trainer"],
  // Обновления платформы (T145): читают все роли админки; черновики, правка и публикация — в updates.ts
  updates: "any",
  // Платежи СБП (T179): чтение и заявления на возврат — поддержка; расчёт, подтверждение и начисление — по can из /admin/billing/status
  billing: ["superadmin", "finance", "support"],
  // Кредиты (ТЗ 9.2.6, credits_ledger.md 5.1–5.3): журнал всех счетов, начисление с 2FA, сверка
  credits: ["superadmin", "finance"],
};

/** Снять модель с публикации / сменить статус запроса — moderator и superadmin */
export const canManageCatalog = (roles: readonly string[] | undefined) => !!roles?.some((r) => r === "superadmin" || r === "moderator");
/** Редактировать тексты лицензий — только superadmin */
export const canEditLicenses = (roles: readonly string[] | undefined) => !!roles?.includes("superadmin");

/** Может ли запустить автопроверку заново (POST .../recheck) */
export const canRecheck = (roles: readonly string[] | undefined) => !!roles?.some((r) => r === "superadmin" || r === "moderator");

export function canAccess(roles: readonly string[] | undefined, section: Section) {
  const need = ACCESS[section];
  if (!roles?.length) return false;
  return need === "any" ? true : roles.some((r) => (need as string[]).includes(r));
}

/** Может ли принимать решения (запасной вариант, если сервер не прислал can_decide).
 *  Заявки с export_review решают только export_control и superadmin; прочие — moderator и superadmin. */
export function canDecide(roles: readonly string[] | undefined, exportReview: boolean) {
  if (!roles?.length) return false;
  if (roles.includes("superadmin")) return true;
  return exportReview ? roles.includes("export_control") : roles.includes("moderator");
}
