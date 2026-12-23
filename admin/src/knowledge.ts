/** Ядро знаний (модуль 3, контракт knowledge-admin-contract.md §1–§8): типы, подписи, права, загрузка. */
import { useEffect, useRef, useState } from "react";
import { API_BASE, ApiError, api } from "./api";
import { session } from "./session";
import type { CollectMeta } from "./collect";

export type KDomain = "auto" | "general" | "structural" | "thermodynamics" | "hydraulics" | "geometry";
export type KSourceStatus = "queued" | "processing" | "active" | "failed" | "disabled" | "needs_ocr" | "legacy";
export type KRights = "own" | "public_domain" | "open_license" | "licensed" | "permission" | "standard_public" | "legacy_unverified";
export type KJobKind = "ingest" | "reindex" | "disable" | "eval" | "inventory";
export type KStage = "upload" | "parse" | "chunk" | "embed" | "index" | "evaluate" | "done";
export type KJobStatus = "queued" | "running" | "done" | "failed" | "cancelled";
type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export type Person = { id?: string | null; email?: string | null; name?: string | null } | null;

export type KSource = {
  id: string;
  title: string;
  authors?: string | null;
  year?: number | null;
  language?: string | null;
  domain: KDomain;
  domain_auto?: boolean;
  status_message?: string | null;
  file_name?: string | null;
  file_ext?: string | null;
  file_size?: number | null;
  sha256?: string | null;
  rights_basis: KRights;
  rights_note?: string | null;
  license_url?: string | null;
  registry_id?: string | null;
  /** T165: ссылка, по которой сервер скачал файл; у загруженных файлом — null. */
  source_url?: string | null;
  visibility: "public" | "internal";
  status: KSourceStatus;
  chunks_total: number;
  chunks_by_domain?: Partial<Record<KDomain, number>> | null;
  latex_chunks?: number | null;
  pages?: number | null;
  novelty?: number | null;
  tags?: string[] | null;
  probe_queries?: string[] | null;
  uploaded_by?: Person;
  /** T201: ключ агента, загрузившего источник (knowledge_analyst — «Сбор»); у загруженных человеком — null */
  added_by?: string | null;
  /** T201: карточка «Сбора» (collect_meta) */
  collect?: CollectMeta | null;
  created_at?: string | null;
  activated_at?: string | null;
  disabled_at?: string | null;
  disabled_by?: Person;
  updated_at?: string | null;
  last_job?: (Pick<KJob, "id" | "status" | "stage" | "progress" | "kind"> & {
    created_at?: string | null;
    finished_at?: string | null;
    /** Распознано страниц по итогу задания (0 — без распознавания); null — задание не завершено. */
    ocr_pages?: number | null;
  }) | null;
  // Флаги прав от сервера (§14 ответа бэкенда): кнопки рисуем по ним
  can_edit?: boolean;
  can_disable?: boolean;
  can_enable?: boolean;
  can_reindex?: boolean;
};

export type LogLine = { at?: string | null; level?: "info" | "warn" | "error" | "debug" | string; text: string };

export type StageCounter = { done?: number | null; total?: number | null };

export type KJob = {
  id: string;
  source_id?: string | null;
  source_title?: string | null;
  kind: KJobKind;
  trigger?: KEvalRun["trigger"] | null;
  cancel_requested?: boolean;
  retry_of?: string | null;
  can_retry?: boolean;
  can_cancel?: boolean;
  stage: KStage | null;
  status: KJobStatus;
  progress: number;
  /** Ключи бэкенда: upload, parse, chunk, embed, route, eval_before, index, eval_after */
  stage_progress?: Record<string, StageCounter> | null;
  message?: string | null;
  error?: string | null;
  attempts?: number | null;
  log?: (LogLine | string)[] | null;
  result?: {
    chunks_total?: number | null;
    chunks_by_domain?: Partial<Record<KDomain, number>> | null;
    latex_chunks?: number | null;
    pages?: number | null;
    novelty?: number | null;
    delta_hit_at_k?: number | null;
    delta_mrr?: number | null;
    source_hits?: number | null;
    eval_before_id?: string | null;
    eval_after_id?: string | null;
    run_id?: string | null;
    hit_at_k?: number | null;
    mrr?: number | null;
    sources?: number | null;
    points?: number | null;
    /** Файл сохранён, но текст не извлечён: изображение или скан, который не распознан (причина — в message). */
    needs_ocr?: boolean | null;
    /** Распознано страниц (0 — без распознавания). */
    ocr_pages?: number | null;
    /** Сканированных страниц пропущено: распознавание выключено. */
    scan_pages_skipped?: number | null;
    /** Пустых страниц. */
    empty_pages?: number | null;
  } | null;
  created_by?: Person;
  created_at?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  heartbeat_at?: string | null;
};

export type Metric = { hit_at_k?: number | null; mrr?: number | null; run_id?: string | null; measured_at?: string | null };

export type KImpact = {
  volume?: {
    chunks_total?: number | null;
    latex_chunks?: number | null;
    pages?: number | null;
    share_core?: number | null;
    by_domain?: { domain: KDomain; chunks: number; share_collection?: number | null; share_core?: number | null }[];
  } | null;
  novelty?: { value?: number | null; percent?: number | null; warning?: boolean; message?: string | null } | null;
  quality?: {
    top_k?: number | null;
    before?: Metric | null;
    after?: Metric | null;
    delta?: Metric | null;
    by_domain?: Record<string, { before?: Metric | null; after?: Metric | null }> | null;
    source_hits?: number | null;
    queries?: number | null;
  } | null;
  probes?: { query: string; before_rank?: number | null; after_rank?: number | null; before_hit?: boolean; after_hit?: boolean }[] | null;
  usage?: { period_days?: number | null; retrievals?: number | null; avg_rank?: number | null; share_answers?: number | null } | null;
};

export type KSourceDetail = KSource & { jobs?: KJob[]; impact?: KImpact | null };

export type KEvalRun = {
  id: string;
  job_id?: string | null;
  source_id?: string | null;
  source_title?: string | null;
  per_query?: { id: string; domain?: string | null; hit?: boolean; rank?: number | null; results?: number | null; source_rank?: number | null }[] | null;
  trigger: "before_ingest" | "after_ingest" | "manual" | "nightly";
  dataset_version?: string | null;
  top_k?: number | null;
  queries?: number | null;
  hit_at_k?: number | null;
  mrr?: number | null;
  by_domain?: Record<string, Metric & { queries?: number | null }> | null;
  source_hits?: number | null;
  points_total?: number | null;
  created_at: string;
};

export type ServiceState = "ok" | "degraded" | "down" | "stale" | "never" | "unavailable" | "unknown";

export type KOverview = {
  checked_at?: string | null;
  knowledge_service?: { status: ServiceState; response_ms?: number | null } | null;
  qdrant?: { status: ServiceState; version?: string | null; collections?: { key: string; name_ru?: string | null; status?: string | null; points?: number | null }[] | null } | null;
  worker?: { status: ServiceState; heartbeat_at?: string | null; current_job_id?: string | null } | null;
  disk?: { free_gb?: number | null; total_gb?: number | null; min_free_gb?: number | null; upload_max_mb?: number | null; low?: boolean } | null;
  points_total?: number | null;
  sources_by_status?: Partial<Record<KSourceStatus, number>> | null;
  queue?: { queued?: number | null; running?: number | null; items?: KJob[] | null } | null;
  last_eval?: KEvalRun | null;
  retrievals?: { h24?: number | null; d7?: number | null } | null;
};

export type CorePoint = { day: string; points_total?: number | null; sources_active?: number | null; hit_at_k?: number | null; mrr?: number | null; retrievals?: number | null };
export type KCoreImpact = { period?: string; days: CorePoint[]; markers?: { day: string; source_id?: string | null; title: string; activated_at?: string | null }[] | null };
export type KSourceImpact = {
  period?: string;
  source_id?: string;
  days: { day: string; retrievals: number; avg_rank?: number | null; share?: number | null }[];
  totals?: { period_days?: number | null; retrievals?: number | null; avg_rank?: number | null; share_answers?: number | null } | null;
};

export type Page<T> = { items: T[]; total?: number; page?: number; page_size?: number };

export const DOMAIN: Record<KDomain | "all", string> = {
  all: "Межотраслевые запросы",
  auto: "Автоматически",
  general: "Общая инженерия",
  structural: "Прочность и конструкции",
  thermodynamics: "Термодинамика",
  hydraulics: "Гидравлика",
  geometry: "Геометрия",
};
export const DOMAINS = ["general", "structural", "thermodynamics", "hydraulics", "geometry"] as const;
export const domainLabel = (d: string | null | undefined) => (d ? (DOMAIN[d as KDomain] ?? d) : "—");
/** Подпись коллекции: сервер присылает name_ru, но на всех экранах держим одни и те же названия. */
export const collectionLabel = (key: string, nameRu?: string | null) => DOMAIN[key as KDomain] ?? nameRu ?? key;

export const SOURCE_STATUS: Record<KSourceStatus, [string, Tone]> = {
  queued: ["В очереди", "neutral"],
  processing: ["Обрабатывается", "accent"],
  active: ["Активен", "success"],
  failed: ["Ошибка", "danger"],
  disabled: ["Отключён", "warning"],
  needs_ocr: ["Нужно распознавание", "warning"],
  legacy: ["Из прежней базы", "neutral"],
};

export const JOB_STATUS: Record<KJobStatus, [string, Tone]> = {
  queued: ["В очереди", "neutral"],
  running: ["Выполняется", "accent"],
  done: ["Готово", "success"],
  failed: ["Ошибка", "danger"],
  cancelled: ["Отменено", "warning"],
};

export const JOB_KIND: Record<KJobKind, string> = {
  ingest: "Добавление источника",
  reindex: "Повторная индексация",
  disable: "Отключение",
  eval: "Оценка качества",
  inventory: "Инвентаризация",
};

export const RIGHTS: Record<KRights, string> = {
  own: "Собственный материал",
  public_domain: "Общественное достояние",
  open_license: "Открытая лицензия",
  licensed: "Лицензия правообладателя",
  permission: "Письменное разрешение",
  standard_public: "Общедоступный стандарт",
  legacy_unverified: "Прежняя база, права не проверены",
};
export const RIGHTS_FORM = ["own", "public_domain", "open_license", "licensed", "permission", "standard_public"] as const;

export const LANGUAGE: Record<string, string> = { ru: "Русский", en: "Английский", other: "Другой" };

export const EVAL_TRIGGER: Record<KEvalRun["trigger"], string> = {
  before_ingest: "До загрузки",
  after_ingest: "После загрузки",
  manual: "Вручную",
  nightly: "Ночная",
};

/** Стадии конвейера, их доли общего прогресса (§4) и ключи счётчиков stage_progress. */
export const STAGES: { id: Exclude<KStage, "done">; label: string; from: number; to: number; unit: string; counters: string[] }[] = [
  { id: "upload", label: "Загрузка", from: 0, to: 5, unit: "", counters: ["upload"] },
  { id: "parse", label: "Разбор", from: 5, to: 30, unit: "стр.", counters: ["parse"] },
  { id: "chunk", label: "Нарезка", from: 30, to: 40, unit: "чанков", counters: ["chunk"] },
  { id: "embed", label: "Эмбеддинги", from: 40, to: 80, unit: "пакетов", counters: ["embed"] },
  { id: "index", label: "Индексация", from: 80, to: 90, unit: "пакетов", counters: ["index"] },
  { id: "evaluate", label: "Оценка", from: 90, to: 100, unit: "запросов", counters: ["eval_after", "eval_before"] },
];
/** Шкала стадий имеет смысл только для заданий, которые обрабатывают файл. */
export const hasPipeline = (j: Pick<KJob, "kind"> | null | undefined) => !j || j.kind === "ingest" || j.kind === "reindex";

/**
 * Форматы полной обработки; сканы PDF и DJVU распознаются (T211, до 1000 страниц). Изображения принимаются
 * со статусом «Нужно распознавание»: их пока не распознают. Тот же статус у скана, который не удалось распознать.
 */
export const FULL_EXT = ["pdf", "djvu", "docx", "xlsx", "txt", "md", "csv"];
export const OCR_EXT = ["png", "jpg", "jpeg", "tif", "tiff"];
/** Подпись под полем файла (и в моках): что принимается и что распознаётся */
export const FORMATS_HINT =
  "Полная обработка: PDF, DJVU, DOCX, XLSX, TXT, MD, CSV. Сканы PDF и DJVU распознаются, до 1000 страниц. Изображения PNG, JPG, TIFF принимаются, но пока не распознаются.";
/** Ограничение распознавания (шаг B на prod, 22.12): файл распознаётся, только если текста в нём в среднем мало —
 *  в смешанном файле (часть страниц с текстовым слоем) отсканированные страницы могут пропускаться */
export const MIXED_SCAN_HINT = "Если в файле часть страниц с текстом, а часть — сканы, отсканированные страницы могут пропускаться.";
export const IMAGE_OCR_TEXT = "Изображения PNG, JPG, TIFF пока не распознаются";

/** Конец предложения: точка, только если текст не кончается на «.», «…», «!» или «?». */
export function sentence(text: string): string {
  const t = text.trim();
  return /[.…!?]$/.test(t) ? t : `${t}.`;
}

/**
 * Плашка у активного источника (zapusk #320). Сервер пишет в status_message две разные вещи:
 * заметки о пропущенных страницах (page_notes) — показываем как есть; и итог неудачной, отменённой
 * или прерванной переиндексации (_restore_source вернул источнику active) — тогда последнее задание
 * failed/cancelled, и текст нужен с пояснением, что в поиске прежняя версия. null — плашки нет.
 */
export function activeNote(s: Pick<KSourceDetail, "status" | "status_message" | "last_job">): string | null {
  const msg = s.status_message?.trim();
  if (s.status !== "active" || !msg) return null;
  const st = s.last_job?.status;
  if (st === "failed" || st === "cancelled") {
    const head = st === "cancelled" ? "Последняя обработка отменена" : "Последняя обработка не удалась";
    // «Обработка отменена» от сервера повторяет заголовок — не дублируем
    const body = /^обработка отменена\.?$/i.test(msg) ? "" : `: ${msg.replace(/\.+$/, "")}`;
    return `${sentence(head + body)} В поиске прежняя версия источника.`;
  }
  return sentence(msg);
}

/**
 * Причина «Нужно распознавание» для показа. Своя причина сервера (скан больше 1000 страниц, слишком большой лист,
 * распознавание выключено…) показывается как есть. Старые сообщения сервера «…будет на шаге 2» (до T211 и
 * NEEDS_OCR_MESSAGE для изображений) заменяются понятным текстом. Без точки в конце: её ставит место показа.
 */
export function ocrReason(message?: string | null, ext?: string | null): string {
  const m = (message ?? "").trim().replace(/[\s.]+$/, "");
  const image = !!ext && OCR_EXT.includes(ext.toLowerCase());
  if (m && !/шаг[еуа]?\s*2/i.test(m)) return m;
  if (/djvu/i.test(m) || ext?.toLowerCase() === "djvu")
    return "В DJVU нет текстового слоя (скан). Сканы DJVU теперь распознаются — переиндексируйте источник";
  // NEEDS_OCR_MESSAGE сервер шлёт для изображений и запасным текстом обработчика — без расширения не угадываем
  return image ? IMAGE_OCR_TEXT : "Нужно распознавание текста";
}
/** Лимит файла источника, МБ (KNOWLEDGE_UPLOAD_MAX_MB): запасной, если /admin/knowledge/overview не прислал
 *  disk.upload_max_mb. Тот же лимит у источника «по ссылке». */
export const MAX_MB = 500;
/** Лимит из ответа сервера, иначе MAX_MB */
export const uploadMaxMb = (o: Pick<KOverview, "disk"> | null | undefined) => {
  const v = o?.disk?.upload_max_mb;
  return typeof v === "number" && v > 0 ? v : MAX_MB;
};
/** 500 → «500», 0,5 → «0,5» */
export const fmtMb = (v: number) => v.toLocaleString("ru-RU", { maximumFractionDigits: 1 });

export const pct = (v: number | null | undefined, digits = 0) =>
  v === null || v === undefined ? "—" : `${(v * 100).toLocaleString("ru-RU", { maximumFractionDigits: digits, minimumFractionDigits: digits })} %`;
export const metric = (v: number | null | undefined) => (v === null || v === undefined ? "—" : v.toLocaleString("ru-RU", { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
/** Изменение метрики в процентных пунктах: +1,2 п. п. */
export function deltaPp(after: number | null | undefined, before: number | null | undefined) {
  if (after === null || after === undefined || before === null || before === undefined) return null;
  return (after - before) * 100;
}
export const fmtPp = (d: number | null) => (d === null ? "—" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${Math.abs(d).toLocaleString("ru-RU", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} п. п.`);
export const ppTone = (d: number | null) => (d === null || Math.abs(d) < 0.05 ? "text-ink-2" : d > 0 ? "text-success" : "text-danger");

export function fmtBytes(n: number | null | undefined) {
  if (n === null || n === undefined) return "—";
  if (n < 1024) return `${n} Б`;
  if (n < 1024 * 1024) return `${(n / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 0 })} КБ`;
  return `${(n / 1024 / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ`;
}

export const personLabel = (p: Person | undefined) => (p ? p.name || p.email || "—" : "—");

// ── права (§1) ────────────────────────────────────────────────────────────────

type Roles = readonly string[] | undefined;
const has = (roles: Roles, ...r: string[]) => !!roles?.some((x) => r.includes(x));
export const canUpload = (roles: Roles) => has(roles, "superadmin", "knowledge_trainer");
export const canRetryJob = canUpload;
export const canEval = (roles: Roles) => has(roles, "superadmin", "knowledge_trainer", "core_engineer");
export const canInventory = (roles: Roles) => has(roles, "superadmin");
/** Отключить и включить: superadmin — любые, трейнер — только свои. Сервер может прислать can_disable. */
export function canToggle(roles: Roles, source: KSource, myId: string | undefined) {
  if (has(roles, "superadmin")) return true;
  return has(roles, "knowledge_trainer") && !!myId && source.uploaded_by?.id === myId;
}
/** Флаг сервера важнее локального расчёта: он знает статус и активные задания. */
export const flag = (v: boolean | undefined, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
export const logText = (l: LogLine | string) => (typeof l === "string" ? l : `${l.at ? new Date(l.at).toLocaleTimeString("ru-RU") + " " : ""}${l.level && l.level !== "info" ? `[${l.level}] ` : ""}${l.text}`);
export const pctInt = (v: number | null | undefined) => (v == null ? 0 : Math.floor(v));

export const isLive = (j: Pick<KJob, "status"> | null | undefined) => !!j && (j.status === "queued" || j.status === "running");

// ── опрос задания ────────────────────────────────────────────────────────────

/** Опрос GET /admin/knowledge/jobs/{id} раз в 2 с, пока задание в очереди или выполняется. */
export function useJobPoll(jobId: string | null, initial?: KJob | null) {
  const [job, setJob] = useState<KJob | null>(initial ?? null);
  const [error, setError] = useState<string | null>(null);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    if (!jobId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const j = await api<KJob>(`/admin/knowledge/jobs/${encodeURIComponent(jobId)}`);
        if (!live.current) return;
        setJob(j);
        setError(null);
        if (isLive(j)) timer = setTimeout(tick, 2000);
      } catch (e) {
        if (!live.current) return;
        setError(e instanceof Error ? e.message : String(e));
        timer = setTimeout(tick, 4000);
      }
    };
    void tick();
    return () => {
      live.current = false;
      if (timer) clearTimeout(timer);
    };
  }, [jobId]);
  return { job, error, setJob };
}

// ── отправка файла (XHR ради upload.onprogress) ─────────────────────────────

export type UploadResult = { source: KSource; job: KJob };

export function uploadSource(form: FormData, onProgress: (loaded: number, total: number) => void, maxMb = MAX_MB): { promise: Promise<UploadResult>; abort: () => void } {
  const xhr = new XMLHttpRequest();
  // Без клиентского таймаута: файл до 500 МБ на медленном канале отправляется долго, прогресс — по onprogress
  xhr.timeout = 0;
  const promise = new Promise<UploadResult>((resolve, reject) => {
    xhr.open("POST", `${API_BASE}/admin/knowledge/sources`);
    const token = session.getToken();
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded, e.total);
    };
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        /* не JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as UploadResult);
      const detail = (body as { detail?: unknown } | null)?.detail;
      let code = `http_${xhr.status}`;
      let message = xhr.status === 413 ? `Файл больше ${fmtMb(maxMb)} МБ` : UPLOAD_ERRORS[xhr.status] ?? `Ошибка сервера (${xhr.status})`;
      let extra: Record<string, unknown> = {};
      if (detail && typeof detail === "object") {
        const d = detail as Record<string, unknown>;
        if (typeof d.code === "string") code = d.code;
        if (typeof d.message === "string" && d.message) message = d.message;
        extra = d;
      } else if (typeof detail === "string" && detail) message = detail;
      if (xhr.status === 401 && token && session.getToken() === token) session.clear("Сессия истекла. Войдите снова.");
      reject(Object.assign(new ApiError(xhr.status, code, message), { detail: extra }));
    };
    xhr.onerror = () => reject(new ApiError(0, "network", "Нет связи с сервером. Файл не отправлен."));
    xhr.onabort = () => reject(new ApiError(0, "aborted", "Отправка отменена"));
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}

const UPLOAD_ERRORS: Record<number, string> = {
  409: "Такой файл уже загружен",
  415: "Формат файла не поддерживается",
  422: "Проверьте поля формы",
  507: "На сервере мало места",
};

// ── T165: источник по ссылке ─────────────────────────────────────────────────

/** Сайты, разрешённые на сервере по умолчанию (KNOWLEDGE_URL_ALLOWLIST) — только для подсказки. */
export const URL_SITES = ["ntrs.nasa.gov", "archive.org", "arxiv.org", "osti.gov", "dtic.mil", "gost.ru"];

export type FromUrlBody = {
  url: string;
  rights_basis: string;
  title?: string;
  authors?: string;
  year?: number;
  language?: string;
  domain?: string;
  rights_note?: string;
  license_url?: string;
  registry_id?: string;
  visibility?: string;
  tags?: string[];
  probe_queries?: string[];
};

/** Ссылка вида https://…: сервер сам скачает файл и поставит его в обработку. */
export function checkSourceUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "Вставьте ссылку на файл";
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return "Это не похоже на ссылку";
  }
  if (u.protocol !== "https:") return "Нужна ссылка https://";
  if (u.username || u.password) return "Ссылка с логином и паролем не подойдёт";
  return null;
}

/** Имя файла из ссылки — для названия источника по умолчанию. */
export function urlTitle(raw: string): string {
  try {
    const last = decodeURIComponent(new URL(raw.trim()).pathname.split("/").filter(Boolean).pop() ?? "");
    const dot = last.lastIndexOf(".");
    const known = dot > 0 && [...FULL_EXT, ...OCR_EXT].includes(last.slice(dot + 1).toLowerCase());
    return (known ? last.slice(0, dot) : last).replace(/[_]+/g, " ").trim();
  } catch {
    return "";
  }
}

/** POST /admin/knowledge/sources/from-url. Ошибка — ApiError с detail (source_id, field). */
export async function uploadSourceFromUrl(body: FromUrlBody): Promise<UploadResult> {
  const token = session.getToken();
  let r: Response;
  try {
    r = await fetch(`${API_BASE}/admin/knowledge/sources/from-url`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "network", "Нет связи с сервером. Ссылка не отправлена.");
  }
  let data: unknown = null;
  try {
    const text = await r.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    /* не JSON */
  }
  if (r.ok) return data as UploadResult;
  const detail = (data as { detail?: unknown } | null)?.detail;
  let code = `http_${r.status}`;
  let message = URL_ERRORS[r.status] ?? `Ошибка сервера (${r.status})`;
  let extra: Record<string, unknown> = {};
  if (detail && typeof detail === "object") {
    const d = detail as Record<string, unknown>;
    if (typeof d.code === "string") code = d.code;
    if (typeof d.message === "string" && d.message) message = d.message;
    extra = d;
  } else if (typeof detail === "string" && detail) message = detail;
  if (r.status === 401 && token && session.getToken() === token) session.clear("Сессия истекла. Войдите снова.");
  throw Object.assign(new ApiError(r.status, code, message), { detail: extra });
}

const URL_ERRORS: Record<number, string> = {
  409: "Эта ссылка уже загружена",
  415: "Формат файла не поддерживается",
  422: "Проверьте ссылку и поля формы",
  429: "Сейчас идут другие скачивания — повторите через несколько минут",
  502: "Сайт недоступен",
  507: "На сервере мало места",
};
