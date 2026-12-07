import { useCallback } from "react";
import { glossaryEntry, useParamGlossary, type Glossary } from "../glossary/paramGlossary";
import { t } from "../i18n/i18n";
import type { SpecItem } from "../types/apiTypes/ModelplaceTypes";

// T151-13: черновик объявления (GET /listings/draft) и карточки каталога приходят с подписями-ключами
// словаря Лаборатории (thrust_N, Pc_MPa, fuel…) и латинскими единицами (N, MPa). Показываем человеческую
// подпись из глоссария параметров на языке сайта; без глоссария — запасная подпись из словаря интерфейса.

/** Похоже на ключ параметра, а не на подпись: латиница с «_» или «.» (thrust_N, cooling_channels.n). */
const RAW_KEY = /^[A-Za-z][A-Za-z0-9]*(?:[_.][A-Za-z0-9]+)+$/;

const FALLBACK: Record<string, [label: string, unit: string | null]> = {
  thrust_N: ["Тяга", "Н"],
  Pc_MPa: ["Давление в камере", "МПа"],
  Pe_MPa: ["Давление на срезе сопла", "МПа"],
  fuel: ["Топливо", null],
  oxidizer: ["Окислитель", null],
  material: ["Материал", null],
  OF_ratio: ["Соотношение компонентов", null],
  expansion_ratio: ["Степень расширения сопла", null],
  safety_factor: ["Коэффициент запаса", null],
};

/** Латинские единицы бэкенда → единицы словаря интерфейса (t() переводит обратно на en/zh). */
// T189: K, cm, m, Pa — сервер присылает их латиницей в проверках и параметрах модели
const UNITS: Record<string, string> = { N: "Н", kN: "кН", MPa: "МПа", kPa: "кПа", Pa: "Па", mm: "мм", cm: "см", m: "м", g: "г", kg: "кг", s: "с", K: "К" };

export function specKey(s: SpecItem): string | null {
  if (s.key) return s.key;
  const label = (s.label ?? "").trim();
  return label && (RAW_KEY.test(label) || label in FALLBACK) ? label : null;
}

export function localizeUnit(unit: string | null | undefined): string | null {
  if (!unit) return null;
  const known = UNITS[unit.trim()];
  return known ? t(known) : unit;
}

/** Подпись и единица характеристики для показа. Подпись автора (не ключ) не трогаем. */
export function humanSpec(s: SpecItem, glossary: Glossary | null): SpecItem {
  const key = specKey(s);
  const label = (s.label ?? "").trim();
  const raw = key != null && (!label || label === key);
  if (!raw) return { ...s, unit: localizeUnit(s.unit) ?? undefined };
  const entry = glossaryEntry(glossary, key, null, false);
  const fallback = FALLBACK[key];
  const nextLabel = entry?.label?.trim() || (fallback ? t(fallback[0]) : key);
  const unit = s.unit ? localizeUnit(s.unit) : entry?.unit || (fallback?.[1] ? t(fallback[1]) : null);
  return { ...s, label: nextLabel, unit: unit ?? undefined };
}

export function useHumanSpec(): (s: SpecItem) => SpecItem {
  const glossary = useParamGlossary();
  return useCallback((s: SpecItem) => humanSpec(s, glossary), [glossary]);
}
