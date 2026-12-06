import type { JsonObject } from './CadTypes';

export type FemStatus = 'queued' | 'running' | 'ok' | 'failed' | 'timed_out' | 'cancelled';
export interface FemRunRequest {
  model_params?: JsonObject | null;
  calculation_settings?: JsonObject | null;
  max_growth?: number;
  timeout_s?: number;
  keep_heavy_artifacts?: boolean;
  note?: string | null;
}
/** Профиль материала из 409 material_profile_required (T151-2; до zapusk #96 — только profile_id и condition) */
export interface FemMaterialProfileOption {
  profile_id: string;
  condition: string;
  label?: string | null;
  manufacturing_process?: string | null;
  heat_treatment?: string | null;
  youngs_modulus_mpa?: number | null;
  strength_0_2_mpa?: number | null;
  allowable_stress_mpa?: number | null;
  is_default?: boolean;
}
/** Сервер запросил выбор профиля для запуска FEM версии CAD; detail — тело 409 как есть */
export interface FemProfileChoice {
  conversationId: string;
  version: number;
  detail: unknown;
}
export interface FemJobAccepted {
  job_id: string;
  conversation_id: string;
  fem_run_id: string;
  version: number;
  status?: string;
}
/** T187: этап, время и оценка долгого FEM. eta_s = null — числа нет, причина в eta_note */
export interface FemProgress {
  step: number;
  total: number;
  label: string;
  started_at?: string | null;
  stage_started_at?: string | null;
  last_activity_at?: string | null;
  elapsed_s?: number | null;
  eta_s?: number | null;
  eta_note?: string | null;
  eta_basis?: string | null;
  stalled?: boolean | null;
  timeout_s?: number | null;
}
/** T187: тепловая часть вердикта FEM — тепловой расчёт той же CAD-версии */
export interface FemThermalVerdict {
  passes: boolean;
  fails?: string[];
  T_wall_K?: number | null;
  max_design_T_K?: number | null;
  profile_id?: string | null;
  applicable?: boolean;
  fem_profile_id?: string | null;
}
/** T187: 409 material_profile_mismatch — FEM запрошен не с тем профилем, что у теплового расчёта */
export interface FemProfileMismatch {
  code: 'material_profile_mismatch';
  message?: string;
  material?: string;
  thermal_profile_id: string;
  requested_profile_id?: string | null;
  thermal_profile_compatible: boolean;
  recompute_available?: boolean;
  hint?: string;
}
export interface FemSummary {
  max_stress_mpa?: number | null;
  limit_stress_mpa?: number | null;
  max_displacement_mm?: number | null;
  total_mass_kg?: number | null;
  node_count?: number | null;
  element_count?: number | null;
  duration_s?: number | null;
  freecad_version?: string | null;
  /** Итог: прочность И тепло (T187) */
  passes?: boolean | null;
  /** Только прочность при 20 °C; нет у прогонов до T187 */
  strength_passes?: boolean | null;
  thermal?: FemThermalVerdict | null;
  text?: string | null;
}
export interface FemPrecheck {
  source_version: number;
  source_cad_state_id: string;
  precheck_run_id: string;
  json_changes: string[];
  fem_started: false;
}
export interface FemRun {
  id: string;
  conversation_id: string;
  cad_state_id?: string | null;
  version: number;
  input_model_version?: string | null;
  run_id: string;
  status: FemStatus;
  created_at: string;
  started_at?: string | null;
  finished_at?: string | null;
  summary?: FemSummary | null;
  progress?: FemProgress | null;
  pre_fem?: FemPrecheck | null;
  updated?: boolean;
  json_changes?: string[];
  clamped?: JsonObject[];
  model_params_new?: JsonObject | null;
  next_action?: { method?: string; url: string; body_hint?: string } | null;
  issues?: JsonObject[];
  issues_note?: string | null;
  notes?: string[];
  error?: string | null;
  files?: Record<string, string>;
}
export interface FemCancel {
  status: 'ok' | 'failed' | 'timed_out' | 'cancelled' | 'cancelling';
  note?: string | null;
}
