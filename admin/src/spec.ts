import type { AdminMe } from "./types";

/**
 * Актуальное ТЗ в разделе «Обновления платформы» (вкладка «ТЗ»). Контракт — mrkriodev/zapusk
 * docs/contracts/admin_spec.md. Бэкенд раз в час сверяет gist ТЗ и хранит ревизии; всё, что показывает
 * вкладка, — исходный markdown и детерминированный разбор, внешний ИИ не участвует.
 * Чтение — любая роль админки; «Синхронизировать сейчас» — только superadmin.
 */

export type SpecTocItem = { level: number; title: string; anchor: string; /** номер строки, с 1 */ line: number };
export type SpecChanges = { version: string; anchor: string; items: string[] };
export type SpecDecision = { n: string; question: string; decision: string; where: string };

export type SpecSyncError = "rate_limited" | "unavailable" | "not_found" | "too_large" | "bad_content";

export type SpecSyncState = {
  enabled: boolean;
  interval_s: number;
  last_success_at: string | null;
  checked_at: string | null;
  last_error: SpecSyncError | string | null;
  last_error_at: string | null;
  retry_after: string | null;
};

/** Элемент списка ревизий (5.2) */
export type SpecRevisionItem = {
  revision_id: string;
  short: string;
  version: string | null;
  gist_updated_at: string;
  synced_at: string;
  sha256: string;
  size: number;
  is_current: boolean;
  /** Черновик (или карточка) ленты «ТЗ обновлено до X.YY» */
  update_id: string | null;
  sections_changed: number | null;
  changes_count?: number | null;
  /** Что синк сделал с карточкой ленты (контракт §6): conflict — карточку правил человек, предложение — в её истории */
  card_sync?: CardSync | null;
};

export type CardSync = "created" | "updated" | "unchanged" | "conflict";
export const CARD_SYNC: Record<CardSync, [string, "neutral" | "success" | "warning" | "accent"]> = {
  created: ["карточка создана", "accent"],
  updated: ["карточка обновлена", "success"],
  unchanged: ["карточка без изменений", "neutral"],
  conflict: ["предложение в истории карточки", "warning"],
};

/** Ревизия целиком (5.1) */
export type SpecRevision = SpecRevisionItem & {
  file_name: string;
  lines?: number;
  gist_url: string;
  toc: SpecTocItem[];
  changes: SpecChanges[];
  decisions: SpecDecision[];
  content_md?: string;
};

export type SpecDoc = { revision: SpecRevision | null; sync: SpecSyncState };
export type SpecRevisionList = { items: SpecRevisionItem[]; next_before: string | null; sync?: SpecSyncState };

export type DiffHunk = { op: "eq" | "del" | "add"; lines: string[] } | { op: "skip"; count: number };
export type DiffSection = {
  status: "added" | "removed" | "changed";
  key: string;
  title: string;
  title_from?: string | null;
  anchor: string | null;
  anchor_from: string | null;
  plus: number;
  minus: number;
  hunks: DiffHunk[];
  truncated: boolean;
};
export type SpecDiff = {
  from: { revision_id: string; version: string | null };
  to: { revision_id: string; version: string | null };
  summary: { added: number; removed: number; changed: number; lines_plus: number; lines_minus: number };
  sections: DiffSection[];
  truncated: boolean;
};

export type SyncStatus = "stored" | "unchanged" | "same_content" | "not_modified";
export type SyncResult = { status: SyncStatus; revision: SpecRevisionItem | null; version: string | null; created_update_id: string | null; sync: SpecSyncState };

export const SPEC_PATH = "/admin/spec";
export const SPEC_REVISIONS_PATH = "/admin/spec/revisions";
export const specRevisionPath = (rev: string) => `/admin/spec/revisions/${encodeURIComponent(rev)}`;
export const SPEC_DIFF_PATH = "/admin/spec/diff";
export const SPEC_SYNC_PATH = "/admin/spec/sync";

export const canSyncSpec = (me: AdminMe | null | undefined) => !!me?.roles.includes("superadmin");

export const SYNC_ERROR: Record<string, string> = {
  rate_limited: "исчерпан лимит запросов GitHub",
  unavailable: "GitHub недоступен (сеть, таймаут или ошибка сервера)",
  not_found: "gist не найден",
  too_large: "файл ТЗ больше допустимого размера",
  bad_content: "файл ТЗ не в UTF-8",
};

/** Текст ошибки ручной синхронизации по коду ответа */
export function syncErrorText(code: string, status: number, fallback: string) {
  if (status === 403) return "Синхронизировать вручную может только superadmin.";
  if (code === "spec_sync_disabled") return "Синхронизация выключена на сервере (SPEC_SYNC_ENABLED=0). Показана сохранённая ревизия.";
  if (code === "spec_sync_busy") return "Синхронизация уже идёт — обновите страницу через минуту.";
  if (code === "spec_rate_limited" || status === 429) return "Лимит запросов GitHub исчерпан — повторите позже. Сохранённая ревизия не изменилась.";
  if (code === "spec_source_unavailable" || status === 502) return "Gist недоступен — сохранённая ревизия не изменилась, следующая попытка по расписанию.";
  return fallback;
}

export const SYNC_STATUS_TEXT: Record<SyncStatus, string> = {
  stored: "Получена новая ревизия ТЗ.",
  unchanged: "Без изменений: эта ревизия gist уже сохранена.",
  same_content: "Без изменений: gist правили, но текст ТЗ тот же.",
  not_modified: "Без изменений: gist не менялся с прошлой проверки.",
};

export const versionLabel = (r: { version: string | null; short?: string; revision_id: string }) => (r.version ? `v${r.version}` : (r.short ?? r.revision_id.slice(0, 7)));

/** «1 пункт», «2 пункта», «5 пунктов» */
export function pointsText(n: number) {
  const m10 = n % 10;
  const m100 = n % 100;
  const word = m10 === 1 && m100 !== 11 ? "пункт" : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? "пункта" : "пунктов";
  return `${n.toLocaleString("ru-RU")} ${word}`;
}
