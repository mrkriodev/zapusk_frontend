import { useMemo, useSyncExternalStore } from "react";
import { useGetCapabilitiesQuery } from "../api/repository/FemApi";
import { getLang, subscribeLang, t } from "../i18n/i18n";
import { localizeUnit } from "../modelplace/specLabels";
import { serverLabel } from "../utils/units";
import type { Capabilities, CapabilityField } from "../types/apiTypes/CapabilityTypes";
import type { Glossary } from "./paramGlossary";
import { useParamGlossary } from "./paramGlossary";

// T151-15: /capabilities и draft.summary приходят с русскими подписями на любом языке сайта.
// Название изделия переводим по id (словарь интерфейса), подписи полей — по ключу из глоссария
// параметров (`product.key`, затем `key`), единицы — словарём единиц. На ru ничего не меняем.

/** Названия изделий каталога по id: русская подпись — ключ словаря интерфейса (en/zh в dict/lab.ts). */
export const PRODUCT_LABELS: Record<string, string> = {
  engine_assembly: "ЖРД в сборе",
  chamber: "Камера, цилиндрическая часть",
  nozzle: "Сопло, сверхзвуковая часть",
  convergent: "Конфузор (дозвуковая часть сопла)",
  inlet_flange: "Фланец входной",
  injector_head: "Головка форсуночная",
  cooling_jacket: "Рубашка охлаждения",
};

/** Подпись изделия на языке сайта: по id, иначе перевод подписи бэкенда, иначе как есть. */
export function productLabel(id: string | null | undefined, label?: string | null): string {
  const known = id ? PRODUCT_LABELS[id] : undefined;
  if (known) return t(known);
  return label ? t(label) : id ?? "";
}

/** Подпись параметра по ключу для en/zh из глоссария; на ru и без записи — подпись бэкенда через словарь. */
export function paramLabel(glossary: Glossary | null, key: string, label: string, product?: string | null): string {
  if (getLang() !== "ru" && glossary) {
    const item = (product && glossary.items[`${product}.${key}`]) || glossary.items[key];
    const text = item?.label?.trim();
    if (text) return text;
  }
  return t(label);
}

export function paramUnit(unit: string | null | undefined): string | null {
  // localizeUnit: латиница бэкенда (mm, MPa) → русская единица словаря; затем t() — на язык сайта (Н → N)
  return unit ? t(localizeUnit(unit) ?? unit) : null;
}

const localizeField = (glossary: Glossary | null, product: string, field: CapabilityField): CapabilityField => ({
  ...field,
  label: paramLabel(glossary, field.key, field.label, product),
  label_raw: field.label_raw ?? field.label,
  // T191: unit_label сервера на языке запроса; старый бэкенд без него — словарь фронта
  unit: serverLabel(field.unit_label) ?? paramUnit(field.unit),
  unit_raw: field.unit_raw ?? field.unit ?? null,
});

export function localizeCapabilities(data: Capabilities, glossary: Glossary | null): Capabilities {
  return {
    ...data,
    products: data.products.map((product) => ({
      ...product,
      label: productLabel(product.id, product.label),
      fields: product.fields.map((field) => localizeField(glossary, product.id, field)),
    })),
  };
}

/** Элементы draft.summary с подписями и единицами на языке сайта (значения не трогаем). */
export function localizeSummary<T extends { key: string; label: string; unit?: string | null; unit_label?: string | null }>(
  items: T[] | null | undefined, glossary: Glossary | null, product?: string | null,
): T[] | undefined {
  return items?.map((item) => ({ ...item, label: paramLabel(glossary, item.key, item.label, product), unit: serverLabel(item.unit_label) ?? paramUnit(item.unit) ?? undefined }));
}

/** useGetCapabilitiesQuery() с подписями на языке сайта; пересчитывается при смене языка и загрузке глоссария. */
export function useLocalizedCapabilities() {
  const query = useGetCapabilitiesQuery();
  const glossary = useParamGlossary();
  const lang = useSyncExternalStore(subscribeLang, getLang);
  // lang — намеренная зависимость: подписи берутся через t()/getLang()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => (query.data ? localizeCapabilities(query.data, glossary) : undefined), [query.data, glossary, lang]);
  // raw — подписи как с бэкенда: для строк, которые уходят в /chat (чипы «Уточнить»: «топливо: керосин»)
  return { ...query, data, raw: query.data };
}

/** Известные короткие ответы диалога без перевода на бэкенде (agent/dialogue.py, engine_dialogue.py). */
const REPLIES: Record<string, string> = {
  "Черновик обновлён.": "Черновик обновлён.",
  "Черновик обновлен.": "Черновик обновлён.",
  "Укажите параметры или изменение черновика.": "Укажите параметры или изменение черновика.",
};

/** Перевести точно совпадающий служебный ответ ассистента; остальной текст — как есть. */
export function localizeReply(content: string): string {
  const key = REPLIES[content.trim()];
  return key && getLang() !== "ru" ? t(key) : content;
}
