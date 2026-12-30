import type { DocRef } from "./UserFilesTypes";
import type { JsonObject } from './CadTypes';
import type { Message } from './MessageTypes';

export interface DialogChatRequest {
  request_id: string;
  text: string;
  expected_draft_revision?: number | null;
  product_id?: string | null;
}
export interface DraftSummaryItem {
  key: string;
  label: string;
  value: string | number | boolean;
  unit?: string | null;
  /** T191: единица на языке запроса (?lang); `unit` — код */
  unit_label?: string | null;
  /** T191: готовая строка на языке запроса — «5 000 Н», «0,5 мм», «керосин»; `value` — код/число */
  display?: string | null;
  /** zapusk #111: "default" — значение не задано в черновике, сервер подставил значение по умолчанию (O/F для пары) */
  origin?: string | null;
}
/** Уровень строки карточки «Как я понял» (T80): atypical — вне типичного (жёлтый), invalid — вне допустимого (красный, запуск заблокирован). */
export type ConfirmLevel = 'ok' | 'atypical' | 'invalid';
export interface ConfirmCardField {
  key: string;
  label: string;
  value: string | number | boolean | null;
  unit: string | null;
  si_value: number | null;
  si_unit: string | null;
  display: string | null;
  /** Что написал пользователь («60 бар», «5 кН»); null — значение не из текста. */
  source_text: string | null;
  origin: 'user' | 'user_message' | 'default' | 'previous' | 'user_file' | 'variant' | null;
  level: ConfirmLevel;
  message: string | null;
  glossary_key: string | null;
}
/** Карточка «Как я понял» перед запуском расчёта сборки (draft.confirm_card; для отдельных деталей null). */
export interface ConfirmCard {
  title: string;
  revision: number;
  status: ConfirmLevel;
  blocking: boolean;
  fields: ConfirmCardField[];
  awaiting_confirmation: boolean;
  skip_allowed: boolean;
  skip_requested: boolean;
  will_skip: boolean;
  message: string | null;
}
/** Ранняя проверка пары «топливо + материал + Pc» (T83, draft.pair_check): оценка, не вердикт полного расчёта. */
export type PairCheckStatus = 'ok' | 'warn' | 'fail' | 'unknown' | 'pending';
export interface PairCheckAlternative {
  kind: 'fuel' | 'film' | 'material';
  label: string;
  /** Поля черновика, которые меняет альтернатива (null — взять умолчание) */
  change: Record<string, string | number | null>;
  status: Exclude<PairCheckStatus, 'pending'>;
  reason: string;
  metrics?: Record<string, number | string | null> | null;
}
export interface PairCheck {
  status: PairCheckStatus;
  reason: string;
  fails?: string[];
  flags?: string[];
  inputs?: JsonObject | null;
  metrics?: Record<string, number | string | null> | null;
  /** Строка справочника пар Исследователя (propellant_pairs.csv) */
  reference?: { CuCrZr_compat?: string; CuCrZr_note?: string; alt_note?: string; source_id?: string; [key: string]: unknown } | null;
  alternatives?: PairCheckAlternative[];
  method?: string;
  estimate?: boolean;
  elapsed_s?: number | null;
}
/** Причина, по которой черновик нельзя запустить; пустой список = ready_to_generate. */
export interface DraftBlocker {
  code: 'missing_inputs' | 'question' | 'propellant_choice' | 'style_choice';
  fields?: string[];
  text?: string | null;
}
export interface DialogDraft {
  params: JsonObject;
  revision: number;
  confirmed_fields: string[];
  missing_inputs: string[];
  summary?: DraftSummaryItem[];
  baseline_version?: number | null;
  base_version?: number | null;
  product_id?: string;
  ready_to_generate?: boolean;
  /** Как задана отдельная деталь; null — ЖРД в сборе; нет поля — сервер старше GEN-01…03 */
  input_mode?: 'dimensions' | 'conditions' | null;
  required_inputs?: string[];
  /** Поля, которые на текущем пути не используются */
  not_applicable?: string[];
  /** Размеры, которые посчитает система */
  derived_inputs?: string[];
  blockers?: DraftBlocker[];
  confirm_card?: ConfirmCard | null;
  pair_check?: PairCheck | null;
}
export interface DialogGeneration {
  active_job_id?: string | null;
  active_draft_revision?: number | null;
  /** Ревизия черновика последнего запуска генерации; сохраняется после завершения задачи. */
  launched_draft_revision?: number | null;
  pending?: boolean;
}
export interface DialogState {
  draft: DialogDraft;
  generation: DialogGeneration;
}
export interface KnowledgeSource {
  citation_id: number;
  chunk_id: string;
  source: string;
  page: number;
  /** Последняя страница, если фрагмент (или цитата) идёт через несколько страниц: «стр. page–page_end» */
  page_end?: number | null;
  chapter: string;
  excerpt: string;
  /** T146: «user» — файл пользователя (user_kb), «core» или нет поля — общее ядро ZAPUSK */
  origin?: "user_file" | "core" | null;
  file_id?: string | null;
  file_name?: string | null;
  /** Место в файле пользователя (zapusk.doc/1 ref) */
  ref?: DocRef | null;
  /** Сведения об источнике и короткие цитаты: поля необязательны, без них вид прежний */
  title?: string | null;
  authors?: string | null;
  source_url?: string | null;
  license?: string | null;
  license_url?: string | null;
  display_mode?: "full" | "quote" | null;
  truncated?: boolean | null;
  /** Источник распознан со скана (OCR): числа стоит сверить с оригиналом. Нет поля — обычный текст */
  ocr?: boolean | null;
}
export interface DialogChatOut extends DialogState {
  conversation_id: string;
  request_id: string;
  user_message: Message;
  assistant_message: Message;
  action: 'reply' | 'clarify' | 'draft_updated' | 'generation_started' | 'generation_pending';
  knowledge_status: 'not_requested' | 'grounded' | 'no_evidence' | 'unavailable';
  sources?: KnowledgeSource[];
  /** T185: варианты ответа; «Повторить» — повторить последний вопрос в Ядро знаний */
  options?: string[];
  /** Счётчик пробного режима гостя (T132), если сервер его присылает */
  trial?: import('../../access/trial').TrialState | null;
  /** T132: PRO — доля израсходованного лимита, % (с 80 %) */
  usage_warning?: { percent?: number; resource?: string; state?: "warn" | "stop"; used?: number; limit?: number; period_end?: string; plan_url?: string } | number | null;
}
/** T185: текст варианта, по которому сервер повторяет последний вопрос в Ядро знаний */
export const KNOWLEDGE_RETRY = 'Повторить';
export interface DialogChatArgs {
  conversationId: string;
  request: Readonly<DialogChatRequest>;
  retryOnce?: boolean;
}
export interface UserSettings {
  skip_confirm_card: boolean;
}

/** T186: этап текущего хода диалога (GET /conversations/{id}/chat/{request_id}/progress) */
export type DialogStage = 'received' | 'range_check' | 'parsing' | 'queued' | 'model' | 'knowledge' | 'applying' | 'done' | 'working';
export interface DialogProgressOut {
  stage: DialogStage | string;
  elapsed_s: number | null;
  stages: string[];
  known: boolean;
  queue_position?: number | null;
  fast?: boolean | null;
}
