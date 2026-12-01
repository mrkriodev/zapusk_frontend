import { API_BASE_URL } from "../api/baseApi";
import { getLocale, t } from "../i18n/i18n";
import type { ListingLicense } from "../types/apiTypes/ListingTypes";
import type { PurchaseStatus, CatalogAuthor, CatalogCard, Distribution, ModelCategory, SpecGroup, SpecItem } from "../types/apiTypes/ModelplaceTypes";

/* Русские строки — ключи перевода; t() применяется при выводе */
export const CATEGORIES: { value: ModelCategory; label: string }[] = [
  { value: "engine_chamber", label: "Камеры сгорания" },
  { value: "nozzle", label: "Сопла" },
  { value: "turbopump", label: "Турбонасосы" },
  { value: "heat_exchanger", label: "Теплообменники" },
  { value: "bracket", label: "Кронштейны" },
  { value: "housing", label: "Корпуса" },
  { value: "manifold", label: "Коллекторы" },
  { value: "other", label: "Другое" },
];
export const categoryLabel = (c: string | null | undefined) => t(CATEGORIES.find((x) => x.value === c)?.label ?? "Другое");

export const LICENSE_SHORT: Record<ListingLicense, string> = {
  personal: "Личное использование",
  commercial: "Коммерческое",
  exclusive: "Исключительные права",
};
export const licenseLabel = (l: string) => t(LICENSE_SHORT[l as ListingLicense] ?? l);

export const fmtPrice = (rub: number) => (rub > 0 ? `${rub.toLocaleString(getLocale())} ₽` : t("Бесплатно"));
export const fmtNumber = (v: string | number) => (typeof v === "number" ? v.toLocaleString(getLocale(), { maximumFractionDigits: 2 }) : v);
export const fmtSpec = (s: SpecItem) => `${fmtNumber(s.value)}${s.unit ? ` ${s.unit}` : ""}`;
export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" });

/** Подпись автора: почта не показывается никогда (контракт §1). */
export function authorLabel(a: CatalogAuthor | null | undefined): string {
  if (a?.label?.trim()) return a.label.trim();
  const name = (!a?.name_hidden && a?.name?.trim()) || t("Автор скрыт");
  if (a?.is_agent) return t("Создано агентом {agent} от имени {author}", { agent: a.agent_name || t("ИИ-агент"), author: name });
  return name;
}

/** Ссылка на файл API (превью PNG/STL): абсолютный URL — как есть, путь — от базы API. */
export function apiUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//.test(path)) return path;
  const p = path.replace(/^\/(api|v1)(?=\/)/, "");
  return `${API_BASE_URL}${p.startsWith("/") ? p : `/${p}`}`;
}

/** Характеристики карточки: сервер отдаёт группы (массивом или {groups}); на всякий случай понимаем и плоский словарь. */
export function specGroups(card: Pick<CatalogCard, "tech_specs">): SpecGroup[] {
  const ts = card.tech_specs as unknown;
  if (!ts) return [];
  if (Array.isArray(ts)) return ts as SpecGroup[];
  if (typeof ts === "object" && Array.isArray((ts as { groups?: unknown }).groups)) return (ts as { groups: SpecGroup[] }).groups;
  if (typeof ts === "object") {
    const items: SpecItem[] = Object.entries(ts as Record<string, unknown>)
      .filter(([, v]) => v != null && (typeof v === "string" || typeof v === "number"))
      .map(([k, v]) => ({ key: k, label: k, value: v as string | number }));
    return items.length ? [{ title: t("Характеристики"), items }] : [];
  }
  return [];
}

/** Пункты условий распространения: от сервера или собранные из флагов. */
export function distributionPoints(d: Distribution | null | undefined, serverPoints?: string[]): string[] {
  if (serverPoints?.length) return serverPoints;
  if (d?.points?.length) return d.points;
  if (!d) return [];
  const out: string[] = [];
  out.push(d.factory_serial_allowed ? t("Можно заказать серийное изготовление на Фабрике") : t("Серийное изготовление не разрешено"));
  if (d.max_units) out.push(t("Не больше {n} шт. по личной лицензии", { n: d.max_units }));
  out.push(d.modification_allowed ? t("Изменять модель можно") : t("Изменять модель нельзя"));
  if (d.attribution_required) out.push(t("Нужно указывать автора"));
  out.push(t("Перепродавать файлы модели нельзя"));
  out.push(d.territory === "ru" ? t("Территория: Россия") : t("Территория: весь мир"));
  const years = /^years:(\d+)$/.exec(d.term || "");
  out.push(years ? t("Срок: {n} лет", { n: years[1] }) : t("Срок: бессрочно"));
  if (d.notes?.trim()) out.push(d.notes.trim());
  return out;
}

export const defaultDistribution = (license: ListingLicense): Distribution => ({
  factory_serial_allowed: license !== "personal",
  max_units: license === "personal" ? 5 : null,
  modification_allowed: license !== "personal",
  attribution_required: license !== "exclusive",
  resale_forbidden: true,
  territory: "world",
  term: "perpetual",
  notes: "",
});

/* Статусы запроса на покупку (русские строки — ключи перевода) */
export const PURCHASE_STATUS: Record<PurchaseStatus, { label: string; tone: string }> = {
  new: { label: "Отправлен автору", tone: "bg-accent-soft text-accent" },
  contacted: { label: "Автор ответил", tone: "bg-success-soft text-success" },
  closed: { label: "Закрыт", tone: "bg-panel-2 text-ink-2" },
  cancelled: { label: "Отменён", tone: "bg-panel-2 text-muted" },
};
