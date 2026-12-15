import type { PassportLaunch } from "./LaunchEstimateTypes";
import type { CadState, ChecksSummary, EngineeringCheck } from "./CadTypes";

/** C1–C3 Лаборатории (бэкенд zapusk #224, docs/contracts/lab_dna_passport.md): ДНК, паспорт, возврат к версии */

export type DnaProvenance = "launch" | "revise" | "reconstructed" | string;

export interface DnaSource {
  id?: string | null;
  registry_id?: string | null;
  title?: string | null;
  basis?: string | null;
  kind?: "max" | "min" | string | null;
}

/** Значение ДНК с confirmed = false — в паспорте отдельной плашкой */
export interface UnconfirmedValue {
  key: string;
  section: string;
  value: unknown;
  unit?: string | null;
  origin?: "user" | "default" | "derived" | "catalog" | "previous" | string | null;
}

export interface AcceptanceCriterion {
  id: string;
  /** Подпись критерия класса (lab.product_class.Criterion.title), по-русски */
  title?: string | null;
  value?: number | string | null;
  unit?: string | null;
  note?: string | null;
}

export interface PassportCheck extends EngineeringCheck {
  level?: string | null;
  margin?: number | null;
  uncertainty?: number | string | null;
  method?: string | null;
  sources?: (DnaSource | string)[] | null;
}

export interface PassportFemRun {
  id: string;
  run_id?: string | null;
  status?: string | null;
  summary?: Record<string, unknown> | null;
  /** C3: расчёт найден по версии, из которой восстановлена эта */
  from_version?: number | null;
  created_at?: string | null;
}

export interface ModelPassport {
  schema: "zapusk.passport/1" | string;
  conversation_id: string;
  version: number;
  created_at?: string | null;
  request: {
    text?: string | null;
    message_id?: string | null;
    job_id?: string | null;
    requested_at?: string | null;
    draft_revision?: number | null;
    base_version?: number | null;
    restored_from?: number | null;
    requested_params?: Record<string, unknown> | null;
    /** C4 (zapusk #226): «оценка → факт» запуска; у старых версий и у возвращённых — null */
    launch?: PassportLaunch | null;
  };
  dna: { schema?: string | null; checksum?: string | null; provenance?: DnaProvenance | null; href?: string };
  generator: {
    known: boolean;
    platform_build?: string | null;
    geometry_engine?: string | null;
    cad_generation_mode?: string | null;
    zapusk_kb_version?: string | null;
    lab_class?: { id?: string | null; status?: string | null } | null;
    glossary_version?: string | null;
    dna_schema?: string | null;
  };
  calculations: {
    engineering?: Record<string, unknown> | null;
    level2?: Record<string, unknown> | null;
    fem_runs?: PassportFemRun[] | null;
  };
  checks?: PassportCheck[] | null;
  checks_summary?: ChecksSummary | null;
  conformance?: { status?: string | null; mismatches?: unknown[] | null; adjustments?: unknown[] | null; [key: string]: unknown } | null;
  limitations: {
    class_status?: string | null;
    method_limitations?: unknown[] | null;
    warnings?: unknown[] | null;
    research?: unknown;
    unconfirmed_values?: UnconfirmedValue[] | null;
    engineering_margin?: AcceptanceCriterion[] | null;
    /** Структурированные строки (api/lab_dna.py limitation_items): {level: info|warning|error, code, path, text_ru, text, params} */
    items?: { level?: string | null; code?: string | null; path?: string | null; text?: string | null; text_ru?: string | null; params?: Record<string, unknown> | null }[] | null;
  };
  dimensions: { total?: number; extracted?: number; confirmed?: number; corrected?: number; href?: string; [status: string]: unknown };
  sources?: DnaSource[] | null;
  status: { product_class?: { id?: string | null; status?: string | null; title?: string | null } | null; verdict?: string | null };
}

export interface CadVersionArgs {
  conversationId: string;
  version: number;
}

export interface RestoreCadResponse {
  cad: CadState;
  restored_from: number;
}

export interface JsonFile {
  blob: Blob;
  fileName?: string;
}
