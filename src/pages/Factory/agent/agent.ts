import { getLang, getLocale, t } from "../../../i18n/i18n";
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
export const UPLOAD_KINDS: SourceKind[] = ["template_machines", "template_rates", "template_constraints", "machine_passport", "certificate", "tech_card", "constraints", "prices", "quality"];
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
};

export const SOURCE_STATUS: Record<SourceStatus, { label: string; tone: string }> = {
  queued: { label: "В очереди", tone: "bg-panel-2 text-ink-2" },
  processing: { label: "Обрабатывается", tone: "bg-accent-soft text-accent" },
  active: { label: "Используется", tone: "bg-success-soft text-success" },
  failed: { label: "Ошибка", tone: "bg-danger-soft text-danger" },
  disabled: { label: "Отключён", tone: "bg-panel-2 text-ink-2" },
  needs_ocr: { label: "Нужно распознавание текста", tone: "bg-warning-soft text-warning" },
  removed: { label: "Удалён", tone: "bg-panel-2 text-muted" },
};

export const RIGHTS_BASIS: Record<RightsBasis, { label: string; hint: string }> = {
  own: { label: "Собственный документ организации", hint: "Паспорта, техкарты, прайсы и протоколы, которые сделала ваша организация" },
  vendor_internal: { label: "Документ поставщика, используется внутри организации", hint: "Используется только внутри организации, не публикуется" },
};

export const SHARE_CONSENT: Record<ShareConsent, string> = {
  none: "Не передавать",
  aggregates: "Только обезличенные сводки",
  general_core: "Можно в общее ядро платформы",
};
/** Версия текста согласия (enums.consent_version сервера) */
export const CONSENT_VERSION = "2026-12-02";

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
  proposed: { label: "Требует подтверждения", tone: "bg-warning-soft text-warning", hint: "Агент нашёл это в документе. В оценке не участвует, пока сотрудник не подтвердит" },
  rejected: { label: "Отклонён", tone: "bg-danger-soft text-danger", hint: "Сотрудник отклонил факт — агент его не использует" },
  expired: { label: "Истёк срок", tone: "bg-danger-soft text-danger", hint: "Срок действия сертификата или ставки прошёл" },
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

/** «Чего не хватает»: код сервера → подпись (ключ перевода); неизвестный код — текст сервера как есть */
export const MISSING_TEXT: Record<string, string> = {
  envelope: "Камера (габарит построения)",
  materials: "Материалы",
  lasers: "Число лазеров у машин",
  tolerance: "Точность без мехобработки",
  min_wall: "Минимальная стенка",
  build_rate: "Производительность, см³/ч",
  rates: "Ставки: машино-час или ₽ за см³",
  lead_time: "Срок изготовления",
  post_processing: "Постобработка",
  inspection: "Контроль",
  roughness: "Шероховатость Ra",
  no_capabilities: "Заполните паспорт возможностей",
};

/** Права по роли — как в api (factory_agent.PERMISSIONS), если сервер не прислал my_permissions */
const BY_ROLE: Record<OrgRole, AgentAction[]> = {
  owner: ["upload", "upload_rates", "confirm_facts", "confirm_rates", "view_rates", "settings", "stop", "purge", "consent", "journal", "probes"],
  technologist: ["upload", "confirm_facts", "probes"],
  manager: ["upload_rates", "confirm_rates", "view_rates", "stop", "journal"],
};
export function agentCan(agent: Agent | undefined, role: OrgRole, action: AgentAction) {
  const perms = agent?.my_permissions ?? BY_ROLE[role];
  return perms.includes(action);
}
export const canUploadKind = (agent: Agent | undefined, role: OrgRole, kind: SourceKind) => agentCan(agent, role, RATE_KINDS.includes(kind) ? "upload_rates" : "upload");
export const canConfirmFact = (agent: Agent | undefined, role: OrgRole, f: AgentFact) => f.editable !== false && agentCan(agent, role, f.fact_type === "rate" ? "confirm_rates" : "confirm_facts");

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

/** Ошибки сервера агента и коды заданий → текст; неизвестный код — сообщение сервера */
export function agentErrorText(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "duplicate": return t("Этот файл уже загружен в ядро организации.");
    case "file_too_large": return t("Файл больше 50 МБ.");
    case "org_quota": return t("Место для файлов организации закончилось (1 ГБ). Удалите старые источники.");
    case "disk_low": return t("На сервере мало места — загрузка временно недоступна. Попробуйте позже.");
    case "invalid_field": return t("Проверьте поля формы.");
    case "invalid_fact": return (getLang() === "ru" && fallback) || t("Проверьте значения: что-то заполнено не так.");
    case "valid_until_required": return t("Срок истёк — укажите новую дату «действует до».");
    case "reason_required": return t("Напишите причину.");
    case "owner_only": return t("Это может сделать только владелец организации.");
    case "password_invalid": return t("Пароль не подошёл.");
    case "confirm_required": return t("Введите слово подтверждения точно как написано.");
    case "purge_pending": return t("Удаление данных уже идёт.");
    case "auto_unavailable": return t("Автоответ пока недоступен.");
    case "forbidden_role": return t("Это действие недоступно для вашей роли в организации.");
    case "org_locked": return t("Организация выходит из платформы или закрыта — изменения недоступны.");
    case "agent_purging": return t("Идёт удаление данных агента — изменения недоступны.");
    case "agent_purged": return t("Данные агента удалены.");
    case "source_busy": return t("Источник ещё обрабатывается. Дождитесь окончания.");
    case "source_locked": return t("Это документ организации: заменить его здесь нельзя, загрузите новую версию в разделе «Компания».");
    case "replace_pending": return t("Замена уже обрабатывается.");
    case "already_removed":
    case "source_removed": return t("Источник уже удалён.");
    case "not_failed": return t("Задание не в ошибке — повторять нечего.");
    case "passport_fact": return t("Данные паспорта меняются в разделе «Паспорт».");
    case "fact_closed": return t("Факт уже заменён или закрыт. Обновите список.");
    case "org_not_found":
    case "source_not_found":
    case "fact_not_found":
    case "job_not_found":
    case "file_not_found":
    case "template_not_found": return t("Не найдено — возможно, уже удалено.");
    // коды заданий (enums.job_error_code)
    case "template_empty": return t("В шаблоне нет строк без ошибок. Исправьте строки и загрузите заново.");
    case "parse_error": return t("Не удалось разобрать файл. Проверьте, что он открывается, и загрузите заново.");
    case "needs_ocr": return t("В файле нет текстового слоя.");
    case "file_missing": return t("Файл не найден на сервере. Загрузите его заново.");
    case "kind_unavailable": return t("Этот вид обработки появится позже.");
    case "qdrant_unavailable": return t("Хранилище поиска было недоступно, попытки закончились. Повторите — файл загружать заново не нужно.");
    case "interrupted":
    case "internal": return t("Сбой обработки на стороне платформы. Повторите — файл загружать заново не нужно.");
    default: return fallback || t("Не удалось выполнить действие. Попробуйте ещё раз.");
  }
}
