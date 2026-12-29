export type Fuel =
  | "Methane"
  | "Kerosene"
  | "LH2"
  | "UDMH"
  | "Ethanol";

export type Oxidizer =
  | "LOX"
  | "NTO"
  | "H2O2"
  | "N2O";

export type EngineMaterial =
  | "Inconel718"
  | "SS316L"
  | "CuCrZr"
  | "Ti6Al4V";

export type CadBackend = "cadquery" | "sdf";

export type CadDownloadFormat = "stl" | "step" | "3mf" | "model_params";

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export interface CoolingChannels {
  n?: number;
  width_mm?: number;
  depth_mm?: number;
}

export interface Injector {
  n_elements?: number;
  hole_r_mm?: number;
}

export interface CustomFeature {
  type?: string;

  [key: string]: unknown;
}

export interface EngineParams {
  product_id?: string;
  /** маршрут генерации: systems — сборка с системами (сравнения ядер у неё нет), shape_plan — одно тело */
  cad_generation_mode?: string | null;
  thrust_N?: number;
  Pc_MPa?: number;
  fuel?: Fuel;
  oxidizer?: Oxidizer;
  OF_ratio?: number;
  expansion_ratio?: number;
  material?: EngineMaterial;
  cycle?: string;
  backend?: CadBackend;
  cooling_channels?: CoolingChannels;
  injector?: Injector;
  custom_features?: CustomFeature[];

  [key: string]: unknown;
}

export interface BoundingBox {
  x?: number;
  y?: number;
  z?: number;
}

export interface Physics {
  T_flame_K?: number;
  T_chamber_K?: number;
  T_wall_max_K?: number;
  t_wall_mm?: number;
  sigma_vm_MPa?: number;
  Isp_vac_s?: number;
  c_star_m_s?: number;
  R_throat_mm?: number;
  R_chamber_mm?: number;
  bounding_box_mm?: BoundingBox;

  [key: string]: unknown;
}

export interface CadFiles {
  stl?: string | null;
  step?: string | null;
  tna_stl?: string | null;
  tna_step?: string | null;
  /** T122: 3MF из STL версии; null — файла нет, поля нет — старый сервер */
  three_mf?: string | null;
  tna_three_mf?: string | null;
  /** T118: облегчённая сетка (бинарный STL до 20 000 треугольников) */
  preview_mesh?: string | null;
  tna_preview_mesh?: string | null;
  model_params?: string | null;
}

export interface GenerationMismatch {
  path: string;
  requested: JsonValue;
  applied: JsonValue;
  source?: string;
}
export interface GenerationConformance {
  status?: string;
  mismatches?: GenerationMismatch[];
  warnings?: string[];
  target_params?: JsonObject;
  base_version?: number | null;
  [key: string]: unknown;
}
/** Проверка инженерного харнесса (harness/checks.py): уровень 1a/1b/2, значение против предела */
export interface EngineeringCheck {
  check: string;
  title?: string;
  verdict?: "pass" | "warn" | "fail" | "error" | "info" | "not_run" | string;
  value?: number | null;
  limit?: number | null;
  unit?: string | null;
  /** T191: единица на языке запроса (?lang); `unit` — код (K, mm). title тоже приходит на языке запроса. */
  unit_label?: string | null;
  limit_kind?: "min" | "max" | string | null;
  message?: string;
  [key: string]: unknown;
}
/** Итог проверок: verdict fail — модель построена, но не проходит хотя бы одну проверку */
export interface ChecksSummary {
  verdict?: "pass" | "warn" | "fail" | "error" | string;
  /** При verdict error: харнесс упал, checks пустые */
  error?: string;
  counts?: Partial<Record<"pass" | "warn" | "fail" | "error" | "info" | "not_run", number>>;
  fails?: string[];
  errors?: string[];
  [key: string]: unknown;
}
export interface GenerationReport {
  requested_params: JsonObject;
  applied_params?: JsonObject | null;
  actual_dimensions?: JsonObject | null;
  actual_expansion_ratio?: number | null;
  conformance?: GenerationConformance | null;
  adjustments?: GenerationMismatch[];
  applied_operations?: JsonObject[];
  warnings?: string[];
  advisor_note?: string | null;
  validation?: JsonObject | null;
  feature_plan?: JsonObject | null;
  /** T175: версия из выбранного варианта PicoGK */
  geometry?: { engine?: string; from_version?: number; voxel_mm?: number | null } | null;
  /** T189: проверки и их итог — по ним цвет и текст статуса карточки */
  checks?: EngineeringCheck[] | null;
  checks_summary?: ChecksSummary | null;
  /** Серия CAD (#452): сохранённый вариант. physics_not_run — какие расчёты для варианта не выполнялись */
  design?: { base_version?: number; engine_core_reused?: boolean; physics_not_run?: string[]; physics_note?: string;
    inherited_checks_from?: number; [key: string]: unknown } | null;
}

export interface CadState {
  id: string;
  conversation_id: string;
  message_id: string | null;
  version: number;
  base_version?: number | null;
  params: EngineParams;
  physics?: Physics | null;
  generation_report?: GenerationReport | null;
  files: CadFiles;
  /** T123: форматы основной модели, например ["stl","step","3mf"] */
  formats?: string[];
  /** T123: kernel — построило ядро; upload — загрузил пользователь (сетка от конвертера приёма) */
  source?: "kernel" | "upload" | string;
  created_at: string;
  /** T175: две модели (CadQuery и PicoGK) на выбор; поля нет или enabled !== true — прежний интерфейс */
  compare?: CadCompare | null;
  /** C1 (zapusk #224): sha256 ДНК изделия; null — ДНК ещё не построена (GET …/dna построит).
   *  Поля нет — сервер без C1–C3: паспорт, ДНК и возврат версии не показываем */
  dna_checksum?: string | null;
  /** C3: версия — возврат к версии N без перегенерации */
  restored_from?: number | null;
}

/** T175: ядро построения варианта модели */
export type CadVariantEngine = "cadquery" | "picogk" | string;
/** pending — вариант поставлен в очередь, но ещё не строится (T208: опрашиваем так же, как building) */
export type CadVariantStatus = "pending" | "building" | "ready" | "failed" | "expired";

/** T214 (docs/contracts/cad_messages_i18n.md): серверное сообщение CAD; warning — плашкой, info — в «Подробностях» */
export interface CadMessage {
  code: string;
  params?: Record<string, number | string | string[] | null> | null;
  text: string;
  /** «error» — с бэкенда #213: показываем как ошибку (красным), не как предупреждение */
  severity?: "error" | "warning" | "info" | string;
}

/** T175: вариант модели одного ядра; метрики null — сервер их не посчитал */
export interface CadVariant {
  id: string;
  engine: CadVariantEngine;
  status: CadVariantStatus;
  build_time_ms?: number | null;
  stl_size_bytes?: number | null;
  watertight?: boolean | null;
  triangles?: number | null;
  volume_mm3?: number | null;
  surface_area_mm2?: number | null;
  bbox_mm?: BoundingBox | null;
  error_code?: string | null;
  error_message?: string | null;
  /** только у PicoGK */
  voxel_mm?: number | null;
  /** T215 (zapusk #198): почему у ready-варианта нет облегчённой сетки (files.preview_mesh = null) */
  preview_note?: string | null;
  /** T222 (zapusk #202, T217): что воксельное ядро не построило, например бобышки — вариант без них. Нет поля — нечего показывать */
  warnings?: string[] | null;
  /** T214: те же сообщения со структурой; текст — на языке запроса (Accept-Language). Есть — берём text отсюда */
  warning_items?: CadMessage[] | null;
  /** признак наличия файла; качаем по …/variants/{id}/download?format=… */
  files?: { stl?: string | null; preview_mesh?: string | null; step?: string | null } | null;
  /** expired — невыбранный PicoGK удалён по сроку (72 ч) */
  expires_at?: string | null;
}

/** T175: сравнение вариантов версии CAD */
export interface CadCompare {
  enabled?: boolean;
  selected_variant_id?: string | null;
  /** номер версии выбранного варианта: v у CadQuery, v+1 у PicoGK */
  selected_version?: number | null;
  items: CadVariant[];
  /** null, пока PicoGK не готов */
  diff?: { volume_delta_pct?: number | null; bbox_delta_mm?: BoundingBox | null; hausdorff_mm?: number | null; hausdorff_p95_mm?: number | null; hausdorff_mean_mm?: number | null; samples?: number | null } | null;
}

export interface CadVersionsResponse {
  items: CadState[];
  current_version: number | null;
}

export interface DownloadCadFileArgs {
  conversationId: string;
  version: number;
  format: CadDownloadFormat;
}

export interface DownloadCadFileResult {
  blob: Blob;
  fileName?: string;
}

export interface ReviseCadArgs {
  conversationId: string;
  version: number;
  modelParams: JsonObject;
  femRunId?: string;
}

/** GET /conversations/{id}/cad/{version}/composition */
export type CadCompositionNode = {
  id: string; label: string; type: "group" | "component"; built: boolean | null; count: number | null;
  files: Partial<Record<CadDownloadFormat, string>>; children: CadCompositionNode[];
};
export type CadComposition = { version: number; available: boolean; nodes: CadCompositionNode[];
  /** false — версия собрана до появления отдельных файлов; нет поля — старый сервер */
  parts_prepared?: boolean | null;
  /** при parts_prepared=false: false — пересборка не поможет, файлы деталей для такой сборки не готовятся */
  parts_rebuild?: boolean | null };
