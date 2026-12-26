import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { t } from "../../i18n/i18n";
import type { PassportItem } from "../../types/apiTypes/UserFilesTypes";

export type Filter = "all" | "todo" | "done";

export const STATUS_TEXT: Record<PassportItem["status"], string> = { extracted: "ждёт проверки", confirmed: "подтверждено", corrected: "исправлено" };
export const STATUS_TONE: Record<PassportItem["status"], string> = {
  extracted: "bg-warning-soft text-ink ring-warning/40",
  confirmed: "bg-success-soft text-success ring-success/40",
  corrected: "bg-accent-soft text-accent-text ring-accent/40",
};
export const METHOD_TEXT: Record<string, string> = {
  dxf_entities: "объекты DXF",
  dwg_to_dxf_entities: "объекты DWG через DXF",
  pdf_vector_text: "векторный текст PDF",
  kompas_reader: "чтение КОМПАС",
  step_pmi: "аннотации STEP",
  model_geometry: "геометрия модели",
};

export function apiError(error: unknown): string {
  const e = error as FetchBaseQueryError & { data?: { detail?: { code?: string; message?: string } } };
  if (e?.status === 404 && e.data?.detail?.code === "feature_disabled") return t("Технический паспорт на сервере пока не включён");
  if (e?.status === 409) return t("Файл ещё читается — откройте паспорт, когда чтение закончится");
  return e?.data?.detail?.message || t("Не удалось загрузить паспорт");
}

/** Число из поля «Исправить»: запятая как десятичный разделитель; не число — оставляем строкой */
export function parseValue(raw: string, before: PassportItem["value"]): PassportItem["value"] {
  const text = raw.trim();
  if (typeof before === "number" || typeof before === "string" && /^[-+]?\d/.test(before)) {
    const n = Number(text.replace(",", ".").replace(/\s/g, ""));
    if (text && Number.isFinite(n)) return n;
  }
  return text;
}

export function visible(item: PassportItem | undefined, filter: Filter) {
  if (!item) return false;
  return filter === "all" || (filter === "todo" ? item.status === "extracted" : item.status !== "extracted");
}

