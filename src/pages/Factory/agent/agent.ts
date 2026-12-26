import { getLocale, t } from "../../../i18n/i18n";
import type { OrgRole } from "../../../types/apiTypes/FactoryTypes";
import type { Agent, AgentAction, AgentFact, AgentStatus, FactStatus, FactType, JobStage, RightsBasis, ShareConsent, SourceKind, SourceStatus } from "../../../types/apiTypes/FactoryAgentTypes";

/* Подписи — русские ключи перевода; t() применяется при показе */

export const AGENT_STATUS: Record<AgentStatus, { label: string; tone: string; hint: string }> = {
  off: { label: "Выключен", tone: "bg-panel-2 text-ink-2", hint: "Агент не изучает данные и не оценивает запросы. Включить его может владелец организации." },
  learning: { label: "Обучается", tone: "bg-accent-soft text-accent", hint: "Агент обрабатывает источники и собирает факты. Оценки запросов появятся на следующем шаге." },
  ready: { label: "Готов", tone: "bg-success-soft text-success", hint: "Ядро собрано. Оценивать запросы агент начнёт, когда на платформе заработают заказы." },
  stopped: { label: "Остановлен", tone: "bg-warning-soft text-warning", hint: "Агент остановлен: данные сохранены, новые источники не обрабатываются." },
  purging: { label: "Удаляем данные", tone: "bg-danger-soft text-danger", hint: "Данные агента удаляются по запросу владельца или при выходе организации." },
  purged: { label: "Данные удалены", tone: "bg-panel-2 text-ink-2", hint: "Данные агента удалены. Журнал действий хранится без текстов." },
};

/** Виды источников, которые можно загрузить файлом */
export const UPLOAD_KINDS: SourceKind[] = ["template_machines", "template_rates", "template_constraints", "machine_passport", "certificate", "tech_card", "constraints", "prices", "quality", "note"];
export const RATE_KINDS: SourceKind[] = ["prices", "template_rates"];

export const SOURCE_KIND: Record<SourceKind, string> = {
  machine_passport: "Паспорт машины",
  certificate: "Сертификат материала",
  tech_card: "Техкарта, режимы",
  constraints: "Ограничения (документ)",
  prices: "Прайс, ставки (документ)",
  template_machines: "Шаблон «Машины»",
  template_rates: "Шаблон «Ставки»",
  template_constraints: "Шаблон «Ограничения»",
  history: "История заказов",
  quality: "Протокол контроля",
  note: "Текст о производстве",
  org_file_link: "Документ организации",
};

export const SOURCE_STATUS: Record<SourceStatus, { label: string; tone: string }> = {
  queued: { label: "В очереди", tone: "bg-panel-2 text-ink-2" },
  processing: { label: "Обрабатывается", tone: "bg-accent-soft text-accent" },
  active: { label: "Активен", tone: "bg-success-soft text-success" },
  failed: { label: "Ошибка", tone: "bg-danger-soft text-danger" },
  disabled: { label: "Отключён", tone: "bg-panel-2 text-ink-2" },
  needs_ocr: { label: "Нужно распознавание текста", tone: "bg-warning-soft text-warning" },
  removed: { label: "Удалён", tone: "bg-panel-2 text-muted" },
};

export const RIGHTS_BASIS: Record<RightsBasis, { label: string; hint: string }> = {
  own: { label: "Собственный документ организации", hint: "Паспорта, техкарты, прайсы и протоколы, которые сделала ваша организация" },
  vendor_internal: { label: "Документ поставщика оборудования или порошка", hint: "Используется только внутри организации, не публикуется" },
};

export const SHARE_CONSENT: Record<ShareConsent, string> = {
  none: "Не передаётся",
  aggregates: "Только обезличенные показатели",
  general_core: "В общее ядро знаний",
};
/** Версия текста согласия; формулировку готовит юрист (контракт T47, 8.2, вопрос 6) */
export const CONSENT_VERSION = "2026-12-draft";

export const FACT_TYPE: Record<FactType, string> = {
  machine: "Машины",
  material: "Материалы",
  constraint: "Ограничения",
  tolerance: "Допуски",
  post_processing: "Постобработка",
  inspection: "Контроль",
  rate: "Ставки",
  lead_time: "Сроки",
  capacity: "Загруженность",
  history_stat: "История",
};
export const FACT_TYPES_UI: FactType[] = ["machine", "material", "constraint", "tolerance", "post_processing", "inspection", "rate", "lead_time"];

export const FACT_STATUS: Record<FactStatus, { label: string; tone: string; hint: string }> = {
  passport: { label: "Из паспорта", tone: "bg-panel-2 text-ink-2", hint: "Взято из паспорта возможностей, который проверил технолог платформы" },
  confirmed: { label: "Подтверждён", tone: "bg-success-soft text-success", hint: "Из шаблона XLSX или подтверждён сотрудником — участвует в оценке" },
  proposed: { label: "Ждёт подтверждения", tone: "bg-warning-soft text-warning", hint: "Агент нашёл это в документе. В оценке не участвует, пока сотрудник не подтвердит" },
  rejected: { label: "Отклонён", tone: "bg-danger-soft text-danger", hint: "Сотрудник отклонил факт — агент его не использует" },
  expired: { label: "Срок истёк", tone: "bg-danger-soft text-danger", hint: "Срок действия сертификата или ставки прошёл" },
  superseded: { label: "Заменён", tone: "bg-panel-2 text-muted", hint: "Есть более новая версия" },
};

/** Стадии обработки источника (12.10.2 + «Факты») и доли общего прогресса */
export const STAGES: { id: Exclude<JobStage, "done">; label: string; unit: string }[] = [
  { id: "upload", label: "Загрузка", unit: "" },
  { id: "parse", label: "Разбор", unit: "стр." },
  { id: "chunk", label: "Нарезка", unit: "фрагм." },
  { id: "embed", label: "Эмбеддинги", unit: "пакетов" },
  { id: "index", label: "Индексация", unit: "пакетов" },
  { id: "facts", label: "Факты", unit: "фрагм." },
  { id: "evaluate", label: "Оценка", unit: "вопросов" },
];

export const TEMPLATES: { id: "machines" | "rates" | "constraints"; kind: SourceKind; label: string; hint: string }[] = [
  { id: "machines", kind: "template_machines", label: "Машины", hint: "Камера, лазеры, слой, точность, производительность, материалы" },
  { id: "rates", kind: "template_rates", label: "Ставки", hint: "Машино-час, ₽ за см³ и кг, подготовка, постобработка, доставка, срочность" },
  { id: "constraints", kind: "template_constraints", label: "Ограничения", hint: "Мин. стенка и отверстие, нависания, масса — по машине и материалу" },
];

/** «Чего не хватает»: код сервера → подпись и куда вести */
export const MISSING_TEXT: Record<string, string> = {
  no_rates: "Нет ставок: машино-час или ₽ за см³",
  no_machine_rate: "Нет ставки машино-часа по машине {machine}",
  no_tolerance: "Не указана точность без мехобработки по машине {machine}",
  no_min_wall: "Не указана минимальная стенка по машине {machine}",
  no_build_rate: "Не указана производительность по машине {machine}",
  no_layer: "Не указана толщина слоя по машине {machine}",
  no_lead_time: "Не указан базовый срок изготовления",
  no_post_processing: "Не описана постобработка: своя или у партнёра",
  no_inspection: "Не описан контроль качества",
  no_constraints: "Нет таблицы ограничений по стенкам, отверстиям и нависаниям",
  no_machines: "Нет данных по машинам: загрузите шаблон «Машины»",
  cert_expired: "Просрочен сертификат материала {material}",
  rate_expired: "Срок действия ставок истёк",
  facts_pending: "Ждут подтверждения фактов: {count}",
  passport_conflict: "Расхождение с паспортом: {field}",
  no_sources: "Нет загруженных источников",
};

/** Права по роли (контракт T47, §5.1, §6.3), если сервер не прислал my_permissions */
const BY_ROLE: Record<OrgRole, AgentAction[]> = {
  owner: ["toggle", "upload", "upload_rates", "confirm", "confirm_rates", "view_rates", "consent", "purge"],
  technologist: ["upload", "confirm"],
  manager: ["upload_rates", "confirm_rates", "view_rates"],
};
export function agentCan(agent: Agent | undefined, role: OrgRole, action: AgentAction) {
  const perms = agent?.my_permissions ?? BY_ROLE[role];
  return perms.includes(action);
}
export const canUploadKind = (agent: Agent | undefined, role: OrgRole, kind: SourceKind) => agentCan(agent, role, RATE_KINDS.includes(kind) ? "upload_rates" : "upload");
export const canConfirmFact = (agent: Agent | undefined, role: OrgRole, f: AgentFact) => agentCan(agent, role, f.fact_type === "rate" ? "confirm_rates" : "confirm");

export const AGENT_ORG_STATUSES = ["approved", "closing"];

export const AGENT_FILE_ACCEPT = ".pdf,.docx,.xlsx,.csv,.txt,.md";
export const AGENT_MAX_MB = 50;

export const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${Math.round(v * 100)} %`);
export const num = (n: number | null | undefined) => (n === null || n === undefined ? "—" : n.toLocaleString(getLocale()));

export function bytes(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} ${t("Б")}`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} ${t("КБ")}`;
  if (n < 1024 ** 3) return `${(n / 1024 / 1024).toLocaleString(getLocale(), { maximumFractionDigits: 1 })} ${t("МБ")}`;
  return `${(n / 1024 ** 3).toLocaleString(getLocale(), { maximumFractionDigits: 1 })} ${t("ГБ")}`;
}

/** Ошибки сервера агента → текст */
export function agentErrorText(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "duplicate": return t("Этот файл уже загружен в ядро организации.");
    case "file_too_large": return t("Файл больше 50 МБ.");
    case "org_quota": return t("Место для файлов организации закончилось (1 ГБ). Удалите старые источники.");
    case "disk_low": return t("На сервере мало места — загрузка временно недоступна. Попробуйте позже.");
    case "invalid_field": return t("Проверьте поля формы.");
    case "invalid_file": return t("Этот формат не подходит: PDF с текстом, DOCX, XLSX, CSV, TXT или MD.");
    case "template_invalid": return t("Шаблон не разобран: проверьте, что колонки не переименованы.");
    case "owner_only": return t("Это может сделать только владелец организации.");
    case "password_required": return t("Введите пароль ещё раз, чтобы подтвердить действие.");
    case "invalid_password": return t("Пароль не подошёл.");
    case "forbidden":
    case "forbidden_role": return t("Это действие недоступно для вашей роли в организации.");
    case "org_locked": return t("Организация выходит из платформы или закрыта — изменения недоступны.");
    case "agent_unavailable": return t("Агент доступен проверенным организациям.");
    case "not_found": return t("Не найдено — возможно, уже удалено.");
    case "invalid_status": return t("В этом статусе действие недоступно.");
    case "parse_failed": return t("Не удалось разобрать файл. Проверьте, что он открывается, и загрузите заново.");
    case "no_text": return t("В файле нет текстового слоя.");
    case "ollama_timeout":
    case "ollama_unavailable":
    case "embed_failed":
    case "qdrant_unavailable":
    case "worker_lost": return t("Сбой обработки на стороне платформы. Повторите — файл загружать заново не нужно.");
    default: return fallback || t("Не удалось выполнить действие. Попробуйте ещё раз.");
  }
}
