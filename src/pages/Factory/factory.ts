import { getLang, t } from "../../i18n/i18n";
import { dictionaries } from "../../i18n/dict";
import type { OrgFileKind, OrgRole, OrgStatus, TechClass } from "../../types/apiTypes/FactoryTypes";

/* Русские строки — ключи перевода; t() применяется при показе */

export const CLASS_LETTER: Record<TechClass, string> = { A: "А", B: "Б", V: "В", G: "Г", D: "Д", E: "Е", ZH: "Ж" };
export const CLASS_ORDER: TechClass[] = ["A", "B", "V", "G", "D", "E", "ZH"];
/** Названия классов (7.8), если сервер не прислал свои */
export const CLASS_NAME: Record<TechClass, string> = {
  A: "Аддитивные по металлу",
  B: "Аддитивные по полимерам",
  V: "Механообработка ЧПУ",
  G: "Листовые и сварные",
  D: "Литьё и формование",
  E: "Гибридные и композиты",
  ZH: "Финишная обработка и контроль",
};

export const ORG_STATUS: Record<OrgStatus, { label: string; tone: string }> = {
  draft: { label: "Черновик", tone: "bg-panel-2 text-ink-2" },
  submitted: { label: "На проверке", tone: "bg-accent-soft text-accent" },
  changes_requested: { label: "Нужны исправления", tone: "bg-warning-soft text-warning" },
  approved: { label: "Проверена", tone: "bg-success-soft text-success" },
  rejected: { label: "Отклонена", tone: "bg-danger-soft text-danger" },
  suspended: { label: "Отключена", tone: "bg-danger-soft text-danger" },
  closing: { label: "Выход запрошен", tone: "bg-warning-soft text-warning" },
  closed: { label: "Закрыта", tone: "bg-panel-2 text-ink-2" },
};

export const ROLE_LABEL: Record<OrgRole, string> = { owner: "Владелец", manager: "Менеджер", technologist: "Технолог" };
export const ROLE_HINT: Record<OrgRole, string> = {
  owner: "Всё: заявка, реквизиты, сотрудники, правила",
  manager: "Паспорт, запросы цен, ответы, заказы, протоколы",
  technologist: "Паспорт, просмотр запросов и заказов, протоколы, статусы производства",
};
export const ROLES: OrgRole[] = ["owner", "manager", "technologist"];

export const FILE_KIND: Record<OrgFileKind, string> = {
  egrul_extract: "Выписка ЕГРЮЛ / ЕГРИП",
  charter: "Устав",
  certificate: "Сертификат",
  qualification: "Квалификация",
  power_of_attorney: "Доверенность",
  other: "Другой документ",
};

export const MAX_FILE_MB = 25;
export const FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg";

export const INSPECTION: { code: string; label: string }[] = [
  { code: "dimensional", label: "Размерный контроль" },
  { code: "cmm", label: "КИМ" },
  { code: "ct", label: "Компьютерная томография" },
  { code: "scan_3d", label: "3D-сканирование" },
  { code: "ndt_ut", label: "УЗК" },
  { code: "ndt_pt", label: "Капиллярный контроль" },
  { code: "witness_samples", label: "Образцы-свидетели" },
];
export const PACKAGE_LEVELS: { code: string; label: string; hint: string }[] = [
  { code: "U1", label: "У1", hint: "STEP и чертёж" },
  { code: "U2", label: "У2", hint: "STEP без чертежа" },
  { code: "U3", label: "У3", hint: "STL и PDF-лист" },
];

/** Пункты, которых не хватает для отправки (Org.missing и 422 incomplete) → подпись и шаг мастера */
export const MISSING: Record<string, { label: string; step: number }> = {
  legal_name: { label: "Полное наименование", step: 1 },
  inn: { label: "ИНН", step: 1 },
  ogrn: { label: "ОГРН / ОГРНИП", step: 1 },
  kpp: { label: "КПП (для юрлица)", step: 1 },
  city: { label: "Город", step: 1 },
  legal_address: { label: "Юридический адрес", step: 1 },
  contact_email: { label: "Почта для связи", step: 1 },
  contact_phone: { label: "Телефон", step: 1 },
  bank_details: { label: "Банковские реквизиты", step: 2 },
  egrul_extract: { label: "Выписка ЕГРЮЛ / ЕГРИП", step: 3 },
  egrul_extract_stale: { label: "Выписка старше 30 дней — загрузите свежую", step: 3 },
  capability: { label: "Хотя бы одна активная строка паспорта", step: 4 },
  rules: { label: "Принять текущую редакцию правил", step: 5 },
};

/** Название из справочника сервера на языке интерфейса: перевод словаря, затем name_en, затем русское */
export function cname(item: { name: string; name_en?: string } | null | undefined, fallback = ""): string {
  if (!item) return fallback;
  const lang = getLang();
  if (lang === "ru") return item.name;
  return dictionaries[lang][item.name] ?? item.name_en ?? item.name;
}

/* ---------- Проверка реквизитов (контрольные суммы ФНС и ЦБ) ---------- */

const digits = (s: string) => /^\d+$/.test(s);
const weighted = (s: string, w: number[]) => w.reduce((acc, k, i) => acc + k * Number(s[i]), 0);

export function innValid(inn: string): boolean {
  if (!digits(inn)) return false;
  if (inn.length === 10) return (weighted(inn, [2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11) % 10 === Number(inn[9]);
  if (inn.length === 12) {
    const n11 = (weighted(inn, [7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11) % 10;
    const n12 = (weighted(inn, [3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) % 11) % 10;
    return n11 === Number(inn[10]) && n12 === Number(inn[11]);
  }
  return false;
}

export function ogrnValid(ogrn: string): boolean {
  if (!digits(ogrn)) return false;
  if (ogrn.length === 13) return Number((BigInt(ogrn.slice(0, 12)) % 11n) % 10n) === Number(ogrn[12]);
  if (ogrn.length === 15) return Number((BigInt(ogrn.slice(0, 14)) % 13n) % 10n) === Number(ogrn[14]);
  return false;
}

export const kppValid = (kpp: string) => /^\d{4}[\dA-Z]{2}\d{3}$/.test(kpp);
export const bikValid = (bik: string) => /^04\d{7}$/.test(bik);

const ACC_W = [7, 1, 3];
const accKey = (s: string) => [...s].reduce((acc, d, i) => acc + ((Number(d) * ACC_W[i % 3]) % 10), 0) % 10 === 0;
/** Расчётный счёт: 20 цифр, ключ по БИК (последние 3 цифры БИК + счёт) */
export const accountValid = (account: string, bik: string) => /^\d{20}$/.test(account) && (!bikValid(bik) || accKey(bik.slice(-3) + account));
/** Корр. счёт: 20 цифр, начинается с 301, ключ по «0» + 5–6 цифры БИК */
export const corrValid = (corr: string, bik: string) => /^301\d{17}$/.test(corr) && (!bikValid(bik) || accKey("0" + bik.slice(4, 6) + corr));

export const emailValid = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/** Размер файла для людей */
export function fileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} ${t("Б")}`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} ${t("КБ")}`;
  return `${(bytes / 1024 / 1024).toFixed(1)} ${t("МБ")}`;
}

/** Ошибки сервера → текст для пользователя */
export function factoryErrorText(code: string | undefined, fallback?: string): string {
  switch (code) {
    case "inn_taken": return t("Организация с этим ИНН уже зарегистрирована или на проверке. Если это ваша компания, попросите владельца пригласить вас.");
    case "org_limit": return t("Можно создать не больше 5 организаций.");
    case "invalid_inn": return t("ИНН не прошёл проверку контрольной суммы.");
    case "invalid_ogrn": return t("ОГРН не прошёл проверку контрольной суммы.");
    case "invalid_kpp": return t("КПП — 9 символов.");
    case "invalid_bik": return t("БИК — 9 цифр, начинается с 04.");
    case "invalid_account": return t("Расчётный счёт не совпадает с БИК: проверьте цифры.");
    case "invalid_corr_account": return t("Корреспондентский счёт не совпадает с БИК: проверьте цифры.");
    case "country_not_supported": return t("Пока подключаем только российские организации.");
    case "incomplete": return t("Заполнены не все обязательные пункты заявки.");
    case "params_invalid": return t("Проверьте параметры технологии.");
    case "capability_exists": return t("Строка с этой технологией уже есть — измените её.");
    case "invalid_process": return t("Технология не найдена или ещё не подключена.");
    case "invalid_material": return t("Выберите материалы из списка.");
    case "forbidden":
    case "forbidden_role": return t("Это действие недоступно для вашей роли в организации.");
    case "last_owner": return t("В организации должен остаться хотя бы один владелец.");
    case "already_member": return t("Этот человек уже в организации.");
    case "invite_exists": return t("Активное приглашение на эту почту уже есть.");
    case "invalid_email": return t("Проверьте почту.");
    case "invite_not_found": return t("Приглашение не найдено.");
    case "invite_expired": return t("Приглашение истекло, отозвано или уже принято. Попросите владельца отправить новое.");
    case "invite_email_mismatch": return t("Приглашение выписано на другую почту. Войдите с той почтой, на которую оно отправлено.");
    case "file_too_large": return t("Файл больше 25 МБ.");
    case "invalid_file": return t("Подходят только PDF, PNG и JPG.");
    case "doc_date_required": return t("Укажите дату выписки.");
    case "file_in_use": return t("Документ приложен к проверке — удалить его нельзя.");
    case "rules_outdated": return t("Правила обновились. Откройте страницу снова и примите актуальную редакцию.");
    case "org_locked": return t("Организация выходит из платформы или закрыта — изменения недоступны.");
    case "invalid_status": return t("В этом статусе заявку изменить нельзя.");
    case "org_not_found": return t("Организация не найдена.");
    default: return fallback || t("Не удалось выполнить действие. Попробуйте ещё раз.");
  }
}
