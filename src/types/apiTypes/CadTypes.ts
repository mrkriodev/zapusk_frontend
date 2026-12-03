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
