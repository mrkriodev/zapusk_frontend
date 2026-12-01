import { EXPORT_CLASSES } from "./moderation";
import type { Distribution, MpRequestStatus, TechSpecs } from "./types";

/** Категории каталога — те же коды, что на сайте (src/modelplace/catalog.ts) */
export const CATEGORY_LABEL: Record<string, string> = {
  engine_chamber: "Камеры сгорания",
  nozzle: "Сопла",
  turbopump: "Турбонасосы",
  heat_exchanger: "Теплообменники",
  bracket: "Кронштейны",
  housing: "Корпуса",
  manifold: "Коллекторы",
  other: "Другое",
};
export const categoryLabel = (c: string | null | undefined) => (c ? (CATEGORY_LABEL[c] ?? c) : "—");

/** Технологии изготовления — коды справочника сервера (api/modelplace_specs.py: TECHNOLOGIES) */
export const TECHNOLOGY_LABEL: Record<string, string> = {
  slm: "SLM — селективное лазерное сплавление",
  ebm: "EBM — электронно-лучевое сплавление",
  ded: "DED — прямое подведение энергии",
  cnc: "Обработка на станках с ЧПУ",
  casting: "Литьё",
  fdm: "FDM — печать пластиком",
  sla: "SLA — фотополимерная печать",
};
export const technologyLabel = (c: string) => TECHNOLOGY_LABEL[c] ?? c;

const num = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

/** Характеристики в строки «название — значение» */
export function specRows(s: TechSpecs | null | undefined): [string, string][] {
  if (!s) return [];
  const rows: [string, string][] = [];
  if (s.material) rows.push(["Материал", s.material]);
  if (s.technology) rows.push(["Технология", technologyLabel(s.technology)]);
  if (s.dims_mm) rows.push(["Габариты", `${num(s.dims_mm.x)} × ${num(s.dims_mm.y)} × ${num(s.dims_mm.z)} мм`]);
  if (s.mass_g != null) rows.push(["Масса", `${num(s.mass_g)} г`]);
  if (s.volume_cm3 != null) rows.push(["Объём", `${num(s.volume_cm3)} см³`]);
  if (s.purpose) rows.push(["Назначение", s.purpose]);
  if (s.recommended_tech?.length) rows.push(["Рекомендованные технологии", s.recommended_tech.map(technologyLabel).join(", ")]);
  for (const p of s.params ?? []) rows.push([p.label || p.key, `${typeof p.value === "number" ? num(p.value) : p.value}${p.unit ? ` ${p.unit}` : ""}`]);
  return rows;
}

/** Условия распространения — те же формулировки, что видит покупатель */
export function distributionPoints(d: Distribution | null | undefined): string[] {
  if (!d) return [];
  const out = [d.factory_serial_allowed ? "Можно заказать серийное изготовление на Фабрике" : "Серийное изготовление не разрешено"];
  if (d.max_units) out.push(`Не больше ${d.max_units} шт. по личной лицензии`);
  out.push(d.modification_allowed ? "Изменять модель можно" : "Изменять модель нельзя");
  if (d.attribution_required) out.push("Нужно указывать автора");
  out.push("Перепродавать файлы модели нельзя");
  out.push(d.territory === "ru" ? "Территория: Россия" : "Территория: весь мир");
  const years = /^years:(\d+)$/.exec(d.term ?? "");
  out.push(years ? `Срок: ${years[1]} лет` : "Срок: бессрочно");
  return out;
}

export const REQUEST_STATUS: Record<MpRequestStatus, { label: string; tone: "accent" | "success" | "neutral" | "warning" }> = {
  new: { label: "Новый", tone: "accent" },
  contacted: { label: "Автор ответил", tone: "success" },
  closed: { label: "Закрыт", tone: "neutral" },
  cancelled: { label: "Отменён покупателем", tone: "warning" },
};

/** Почему модель не видна в каталоге (hidden_reason от сервера) */
export const HIDDEN_REASON: Record<string, string> = {
  unpublished: "Снята администратором",
  hidden_claim: "Скрыта по заявлению",
  export_review: "На экспортном контроле",
  export_controlled: "Скрыта: контролируемый экспорт",
  withdrawn: "Отозвана автором",
};
export const hiddenReasonLabel = (r: string | null | undefined) => (r ? (HIDDEN_REASON[r] ?? r) : "Скрыта");

/** Фильтр «Состояние» в списке опубликованных */
export const LISTING_STATE: { value: string; label: string }[] = [
  { value: "", label: "Все" },
  { value: "visible", label: "В каталоге" },
  { value: "hidden", label: "Скрытые" },
  { value: "unpublished", label: "Снятые с публикации" },
];

/** Класс экспортного контроля — коротко для таблиц */
export const EXPORT_CLASS_LABEL: Record<string, string> = Object.fromEntries(EXPORT_CLASSES.map((c) => [c.id, `Экспорт: ${c.label.toLowerCase()}`]));
