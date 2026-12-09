/**
 * T201: режим «Сбор» аналитика ядра знаний (бэкенд mrkriodev/zapusk#185, api/knowledge_collect.py).
 * Один и тот же словарь collect приходит в деталях запуска knowledge_analyst (details.collect),
 * в последнем отчёте (/admin/agents/knowledge_analyst/reports/latest → collect) и — карточкой —
 * в источнике (/admin/knowledge/sources/{id} → collect). Только просмотр.
 */

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export type RightsClass = "A" | "B" | "C" | "reject";
export type CatalogStatus = "on" | "off" | "off_until_key" | "doi_only" | string;

export type CollectGap = {
  key: string;
  kind: "eval_miss" | "retrieval_empty" | "h7_stage" | "topic" | "learned" | string;
  label: string;
  domain?: string | null;
  concepts?: string[];
  priority?: number | string | null;
  queries_en?: string[];
  queries_ru?: string[];
  hints?: string[];
  taken?: number;
};
type GapCard = Pick<CollectGap, "key" | "kind" | "label" | "domain" | "concepts">;

export type CollectItem = {
  title: string;
  catalog: string;
  catalog_id?: string | null;
  card_url?: string | null;
  file_url?: string | null;
  rights_class?: RightsClass | null;
  license?: string | null;
  section?: string | null;
  pages?: number | null;
  size?: number | null;
  gap?: GapCard | null;
  /** только у загруженных */
  source_id?: string | null;
  job_id?: string | null;
  /** только у «подготовлено»: файл не скачивался, проверен по HEAD */
  content_type?: string | null;
  head_status?: string | null;
  lre?: boolean | null;
  file_checked?: boolean;
  deferred_checks?: string[];
};

export type CollectHuman = {
  title: string;
  catalog: string;
  catalog_id?: string | null;
  card_url?: string | null;
  file_url?: string | null;
  year?: number | null;
  rights_class?: RightsClass | null;
  license?: string | null;
  reason: string;
  gap?: GapCard | null;
};

export type CollectRejected = { title: string; catalog: string; card_url?: string | null; code: string; message: string };

export type BatchVerdict = "ok" | "unknown" | "rolled_back" | "rollback_needed" | "waiting" | "expired";
export type BatchCheck = {
  batch_id: string;
  sources?: number;
  verdict: BatchVerdict | string;
  baseline?: { eval_run_id?: string | null; hit_at_k?: number | null; mrr?: number | null } | null;
  per_source?: { source_id: string; title?: string; status?: string | null; delta_hit_at_k?: number | null; delta_mrr?: number | null }[];
  disabled?: string[];
  reasons?: string[];
  /** только в сводке */
  disabled_count?: number;
  total_delta_hit_at_k?: number;
  total_delta_mrr?: number;
};

export type CollectLimits = {
  daily?: number;
  daily_mb?: number;
  file_max_mb?: number;
  max_drop?: number;
  rate_per_host_s?: number;
  rate_arxiv_s?: number;
  errors_in_row_stop?: number;
  rf_server?: boolean;
  catalogs?: string[];
  ollama?: boolean;
  catalog_status?: Record<string, CatalogStatus>;
  robots_strict?: boolean;
};

export type Collect = {
  enabled?: boolean;
  /** #185 f152df8: у прошлых запусков в карточке исполнителя — только сводка; полный раздел — по ?run_id= */
  summary_only?: boolean;
  uploaded_count?: number;
  prepared_count?: number;
  human_count?: number;
  rejected_count?: number;
  errors_count?: number;
  /** «Сбор» упал — отчёт аналитика при этом сохранён */
  error?: string | null;
  mode?: "prepare" | "auto" | string;
  limits?: CollectLimits;
  day?: { uploaded_24h: number; mb_24h: number };
  batch_id?: string;
  gaps?: CollectGap[];
  found?: number;
  duplicates?: number;
  uploaded?: CollectItem[];
  prepared?: CollectItem[];
  human?: CollectHuman[];
  rejected?: Record<string, number>;
  rejected_examples?: CollectRejected[];
  stopped?: string | null;
  errors?: { code: string; host?: string | null; catalog?: string | null; message?: string }[];
  requests?: number;
  hosts?: Record<string, number>;
  batch?: { id: string; created_at: string; sources: string[] } | null;
  checks?: BatchCheck[];
};

/** Карточка «Сбора» в источнике (knowledge_sources.collect_meta) */
export type CollectMeta = {
  catalog?: string | null;
  catalog_id?: string | null;
  doi?: string | null;
  license?: string | null;
  rights_class?: RightsClass | null;
  rights_reason?: string | null;
  card_url?: string | null;
  file_url?: string | null;
  export_control?: string | null;
  gap?: GapCard | null;
  batch_id?: string | null;
  lre_group?: boolean | null;
  section?: string | null;
  query?: string | null;
  checked_at?: string | null;
  pages?: number | null;
};

export const MODE: Record<string, string> = { prepare: "Подготовка", auto: "Авто" };

export const CATALOG: Record<string, string> = {
  ntrs: "NTRS (NASA)", arxiv: "arXiv", osti: "OSTI", openalex: "OpenAlex", unpaywall: "Unpaywall",
  doaj: "DOAJ", zenodo: "Zenodo", cyberleninka: "КиберЛенинка",
};
export const catalogLabel = (k?: string | null) => (k ? CATALOG[k.toLowerCase()] ?? k : "—");

export const CATALOG_STATUS: Record<string, [string, Tone]> = {
  on: ["включён", "success"],
  off: ["выключен", "neutral"],
  off_until_key: ["ждёт ключ", "warning"],
  doi_only: ["только DOI", "accent"],
};
export const catalogStatus = (s?: string | null): [string, Tone] => (s ? CATALOG_STATUS[s] ?? [s, "neutral"] : ["—", "neutral"]);

export const RIGHTS_CLASS: Record<string, [string, Tone, string]> = {
  A: ["A", "success", "открытая лицензия или US Gov: CC0, CC BY(-SA), Apache, MIT"],
  B: ["B", "accent", "свободный доступ с ограничениями: NTRS с разрешением, CC BY-NC/ND, arXiv"],
  C: ["C", "warning", "права неясны — решает человек"],
  reject: ["отказ", "danger", "загружать нельзя"],
};
export const rightsClass = (c?: string | null): [string, Tone, string] => (c ? RIGHTS_CLASS[c] ?? [c, "neutral", ""] : ["—", "neutral", ""]);

export const VERDICT: Record<string, [string, Tone]> = {
  ok: ["В порядке", "success"],
  unknown: ["Без метрик", "neutral"],
  rolled_back: ["Откат: источники отключены", "danger"],
  rollback_needed: ["Нужен откат (режим «Подготовка»)", "warning"],
  waiting: ["Ждёт индексации", "accent"],
  expired: ["Не дождались", "neutral"],
};
export const verdict = (v: string): [string, Tone] => VERDICT[v] ?? [v, "neutral"];

export const REJECT: Record<string, string> = {
  not_relevant: "не по теме пробела",
  export_control: "экспортные пометки",
  rights_reject: "права не позволяют",
  blacklisted: "сайт в чёрном списке",
  file_too_large: "файл больше лимита",
  response_too_large: "ответ больше лимита",
  no_text_layer: "нет текстового слоя",
  too_short: "слишком короткий",
  garbage: "много мусора в тексте",
  empty: "пустой файл",
  pdf_broken: "битый PDF",
  docx_broken: "битый DOCX",
  signature_mismatch: "тип файла не совпал",
  unsupported_format: "формат не поддерживается",
  file_check: "файл не прошёл проверку",
  network: "сеть",
  timeout: "таймаут",
  rate_limited: "каталог ограничил запросы",
  bad_redirect: "плохое перенаправление",
  too_many_redirects: "много перенаправлений",
  bad_json: "каталог вернул не JSON",
  not_a_file: "по ссылке страница, не файл",
};
export const rejectLabel = (c: string) => REJECT[c] ?? c;

export const GAP_KIND: Record<string, string> = {
  eval_miss: "промах контрольного набора",
  retrieval_empty: "вопросы без ответа",
  h7_stage: "этап H7",
  topic: "тема из списка",
  learned: "выученная тема",
};
export const gapKind = (k: string) => GAP_KIND[k] ?? k;

export const STOPPED: Record<string, string> = {
  daily_limit: "суточный лимит загрузок",
  daily_mb: "суточный лимит объёма",
  budget: "кончился бюджет времени",
  request_budget: "кончился лимит запросов",
};
export const stoppedLabel = (s: string) => {
  if (s.startsWith("errors_in_row")) return `подряд ошибки каталогов${s.includes(":") ? ` (${s.split(":").slice(1).join(":").trim()})` : ""}`;
  return STOPPED[s] ?? s;
};

/** Знак у дельты: +0,012 / −0,031 */
export const fmtDelta = (v?: number | null) => {
  if (v == null || Number.isNaN(v)) return "—";
  const s = Math.abs(v).toLocaleString("ru-RU", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return v > 0 ? `+${s}` : v < 0 ? `−${s}` : s;
};

/** collect запуска: бэкенд может отдать его полем run.collect или внутри run.details */
export const runCollect = (r: { collect?: Collect | null; details?: { collect?: Collect | null } | null }) => r.collect ?? r.details?.collect ?? null;

/** Кто добавил источник: ключ агента из added_by */
export const ADDED_BY: Record<string, string> = { knowledge_analyst: "аналитик ядра (агент, «Сбор»)" };
export const addedByLabel = (k: string) => ADDED_BY[k] ?? `агент ${k}`;

/** Проверки файла, которые «Подготовка» откладывает до «Авто» (файл не скачивается) */
export const DEFERRED: Record<string, string> = {
  magic_bytes: "тип по содержимому",
  text_layer: "текстовый слой",
  min_pages: "не меньше 3 страниц",
  garbage: "мусор в тексте",
  sha256_duplicate: "дубль по SHA-256",
  export_markers_in_text: "экспортные пометки в тексте",
  lre_in_text: "ЖРД по тексту",
  section_by_text: "раздел по тексту",
};
export const deferredLabel = (k: string) => DEFERRED[k] ?? k;
