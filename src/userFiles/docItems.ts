import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { propellantLabel } from "../pages/Home/Creating/components/chat/clarifyOptionsData";
import { getLang, t } from "../i18n/i18n";
import { dimLabel, dimText } from "./dimText";
import type { DocRef, EngineeringDocument } from "../types/apiTypes/UserFilesTypes";
import { toleranceLabel } from "./toleranceLabel";
import { CONFIDENCE_CONFIRM, formatNumber } from "./texts";

// Значения документа zapusk.doc/1 строками карточки «Как я понял»: общие для «Моих файлов» (FileCard) и чата (T184)

/** Значение документа в виде строки карточки */
export type DocItem = {
  id: string;
  key: string | null;
  label: string;
  raw: string | null;
  display: string;
  /** Код перечисления (Kerosene, LOX) и исходный текст файла — для подсказки */
  code?: string | null;
  valueRaw?: string | null;
  unit: string | null;
  si: number | null;
  ref: DocRef;
  confidence: number;
  needsConfirm: boolean;
  /** Своя подсказка «проверьте» вместо общей про низкую уверенность (обозначение со скана) */
  check?: string | null;
  /** T194: card=folded — не основная карточка, показывается по «Ещё N значений — проверьте» */
  folded: boolean;
};

const fmt = (value: number | string | boolean, unit?: string | null) => {
  const text = typeof value === "number" ? formatNumber(value) : typeof value === "boolean" ? (value ? t("да") : t("нет")) : value;
  return unit ? `${text} ${unit}` : text;
};

const TITLE_FIELDS = [
  ["designation", "Обозначение"], ["name", "Наименование"], ["material", "Материал"],
  ["mass_kg", "Масса"], ["scale", "Масштаб"], ["sheet", "Лист"],
] as const;

const GEOM_LABEL: Record<string, string> = {
  volume_mm3: "Объём", area_mm2: "Площадь поверхности", mass_kg: "Масса", min_wall_mm: "Минимальная стенка",
  overhang_area_mm2: "Площадь нависаний", size_x_mm: "Габарит X", size_y_mm: "Габарит Y", size_z_mm: "Габарит Z",
};

/** Перечисления Лаборатории с подписью из её словаря (T151): fuel/oxidizer — Kerosene → «керосин» */
const ENUM_KEYS = new Set(["fuel", "oxidizer"]);
const enumDisplay = (key: string | null, value: number | string | boolean) =>
  key && ENUM_KEYS.has(key) && typeof value === "string" ? propellantLabel(value) : null;

/** Все значения документа с value_id: params, dimensions, основная надпись, geometry.values */
export function collect(doc: EngineeringDocument, label: (key: string | null, raw: string) => string): DocItem[] {
  const items: DocItem[] = [];
  // Свойства 3D-модели КОМПАС показывает своя карточка (KompasModelCard): в расчёт их не переносим
  if (doc.model3d) return items;
  // Расчётный файл: сводку показывает CaeModelCard, подтверждать и переносить нечего
  if (doc.kind === "mesh") return items;
  const need = (v: { needs_confirm?: boolean; confidence: number }) => v.needs_confirm ?? v.confidence < CONFIDENCE_CONFIRM;
  doc.params.forEach((p, i) => {
    const tolerance = toleranceLabel(p.tolerance_kind, p.label_raw);
    items.push({
      // подпись допуска отличается от файла только заглавной буквой — исходную под строкой не повторяем
      id: p.value_id ?? `params/${i}`, key: p.key, label: tolerance ?? label(p.key, p.label_raw),
      raw: tolerance?.toLowerCase() === p.label_raw.toLowerCase() ? null : p.label_raw,
      display: enumDisplay(p.key, p.value) ?? fmt(p.value, p.unit), unit: p.unit,
      code: enumDisplay(p.key, p.value) != null ? String(p.value) : null, valueRaw: p.value_raw ?? null, si: p.si_value ?? null, ref: p.ref, confidence: p.confidence, needsConfirm: need(p), folded: p.card === "folded",
    });
  });
  doc.dimensions.forEach((d, i) => {
    items.push({
      // как на чертеже: ⌀8 H10 (+0,058) мм, R8 мм, M12, 37°38′ (dimText — общий с паспортом)
      id: d.value_id ?? `dimensions/${i}`, key: null, label: t(dimLabel(d)), raw: null, display: dimText(d, getLang()),
      unit: d.unit, si: null, ref: d.ref, confidence: d.confidence, needsConfirm: need(d), folded: d.card === "folded",
    });
  });
  const tb = doc.title_block;
  // Примечание scan_ocr_check_designation: обозначение со скана прочитано без дообученной модели — сверить с чертежом
  const checkDesignation = doc.errors.some((e) => e.code === "scan_ocr_check_designation");
  if (tb) {
    for (const [field, name] of TITLE_FIELDS) {
      const value = tb[field];
      if (value == null || value === "") continue;
      const check = field === "designation" && checkDesignation;
      const place = tb.cells?.[field] ?? tb;
      const ocr = place.ref.origin === "ocr";
      items.push({
        id: `title_block/${field}`, key: field === "material" ? "material" : null, label: t(name), raw: null,
        display: field === "mass_kg" ? fmt(value, t("кг")) : String(value), unit: null, si: null, ref: place.ref,
        confidence: place.confidence, needsConfirm: check || ocr || need(tb), folded: false,
        check: check ? t("Прочитано без дообученной модели — сверьте с чертежом") : ocr ? t("Распознано со скана — проверьте") : null,
      });
    }
  }
  for (const [key, g] of Object.entries(doc.geometry?.values ?? {})) {
    items.push({
      // Единицы геометрии ставит читатель (мм, мм², мм³), не файл — переводим
      id: g.value_id ?? `geometry/${key}`, key: null, label: t(GEOM_LABEL[key] ?? key), raw: null, display: fmt(g.value, t(g.unit)),
      unit: g.unit, si: null, ref: g.ref, confidence: g.confidence, needsConfirm: need(g), folded: g.card === "folded",
    });
  }
  return items;
}

/** HTTP-статус ошибки RTK Query; для PARSING_ERROR (HTML от nginx на 502/504) — исходный статус ответа. */
export function httpStatus(e: unknown): FetchBaseQueryError["status"] | undefined {
  const err = e as FetchBaseQueryError | undefined;
  if (err?.status === "PARSING_ERROR") return err.originalStatus;
  return err?.status;
}

