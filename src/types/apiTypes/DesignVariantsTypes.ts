import type { DialogDraft, DialogGeneration } from "./DialogTypes";

/** B2 / T84 (zapusk #249, docs/spec_notes/B2_tz_note.md): варианты параметров черновика ЖРД до генерации.
 *  Не путать с geometry_variants (T175: CadQuery / PicoGK одной версии CAD). */
export type DesignVariantKind = "base" | "isp" | "light" | "margin" | "fix";
export type DesignVariantsStatus = "ready" | "pending" | "unavailable";

/** Масса оболочки: shell_v1 (±30 %) до F4, f4_contour_v1 после — uncertainty_pct тогда null, есть uncertainty_note. */
export interface DesignVariantMass {
  mass_kg: number | null;
  uncertainty_pct?: number | null;
  uncertainty_note?: string | null;
  method?: string | null;
  basis?: string | null;
}

/** Запасы в % от предела; отрицательный — предел превышен. Twc_coking_pct — только для RP-1, иначе null. */
export interface DesignVariantMargins {
  Twg_pct?: number | null;
  Twc_coking_pct?: number | null;
  dp_pct?: number | null;
  separation_pct?: number | null;
  /** zapusk #271: null, когда это то же число, что Twg_pct (T стенки и предел из одного расчёта) — строку не показываем. */
  material_T_pct?: number | null;
}

export type DesignVariantChange = Record<string, string | number | null>;

export interface DesignVariant {
  key: string;
  kind: DesignVariantKind | string;
  label: string;
  change: DesignVariantChange;
  /** zapusk #273: готовые подписи значений патча на языке запроса — material_profile_id → «CU-04 — состояние», как в
   *  спецификации. Нет поля (бэкенд до #273) — показываем код. */
  change_display?: Record<string, string> | null;
  status: "ok" | "warn" | "fail" | string;
  reason?: string | null;
  /** Краткое сравнение с базой — по-русски */
  why?: string | null;
  isp_vac_s?: number | null;
  mass?: DesignVariantMass | null;
  margins?: DesignVariantMargins | null;
}

export interface DesignVariants {
  schema?: string;
  status: DesignVariantsStatus;
  /** Почему список пуст (по-русски) */
  reason?: string | null;
  draft_revision: number;
  estimate?: boolean;
  base?: DesignVariant | null;
  variants: DesignVariant[];
  best?: { isp?: string | null; mass?: string | null; margin?: string | null } | null;
  free_fields?: string[];
}

export interface DesignVariantsArgs { conversationId: string; draftRevision?: number | null; attempt?: number; lang?: string }

export interface ApplyDesignVariantArgs { conversationId: string; key: string; draftRevision: number }

export interface ApplyDesignVariantOut {
  draft: DialogDraft;
  generation?: DialogGeneration;
  applied: { key: string; kind: string; label: string; change: DesignVariantChange };
}
