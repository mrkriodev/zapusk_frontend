/* Ядро знаний → «Черновики Справочника» (T230): черновики статей, собранные аналитиком ядра знаний,
   проверка ИИ-инженера Лаборатории и решение человека. Формы — по ответам /admin/spravochnik/…
   Экран ничего не публикует: одобренный черновик выгружается в md для PR сайта. */

import { useCallback, useEffect, useState } from "react";
import { api, ApiError, send } from "./api";
import { canAccess } from "./roles";

export const SD_BASE = "/admin/spravochnik";

export type SdTopicState = "available" | "draft_open" | "duplicate" | "excluded";
export type SdTopic = { slug: string; section: string; title: string; concept: string; reserve: boolean; state: SdTopicState; reason: string };
export type SdTopics = { frontend_ref: string; items: SdTopic[] };

export type SdStatus = "draft" | "returned" | "approved" | "rejected";
export type SdLabResult = "ok" | "fail" | "unknown";
export type SdSummary = Partial<Record<SdLabResult, number>>;

export type SdBrief = {
  id: string;
  slug: string;
  section: string;
  title: string;
  status: SdStatus;
  confirmed_count: number;
  flagged_count: number;
  created_by: string;
  created_at: string;
  lab_checked: boolean;
  lab_summary?: SdSummary | null;
  decided_by?: string | null;
  decided_at?: string | null;
};

export type SdValue = {
  value?: number | null;
  constants?: Record<string, number | null> | null;
  page?: number | null;
  page_end?: number | null;
  from_ocr: boolean;
  source_id: string;
  source_title?: string | null;
  source_url?: string | null;
};

export type SdRowStatus = "confirmed" | "mismatch" | "incomparable" | "single_source" | "ocr_only";

export type SdRow = {
  id: string;
  key: string;
  kind: "value" | "formula";
  quantity: string;
  unit: string;
  material?: string | null;
  material_name?: string | null;
  temperature_K?: number[] | null;
  state?: string | null;
  state_name?: string | null;
  regime?: string | null;
  display_value: string;
  display_unit?: string | null;
  status: SdRowStatus | string;
  status_label: string;
  in_calc: boolean;
  notes: string[];
  values: SdValue[];
  lab?: { result: SdLabResult; label: string; remarks: string[] } | null;
  /** Строку нужно закрыть перед одобрением: статус не «подтверждено» или проверка не «сошлось» */
  needs_closing?: boolean;
  /** Кто и когда закрыл строку (после одобрения) */
  closed_by?: string | null;
  closed_at?: string | null;
};

export type SdSource = { source_id: string; title?: string | null; authors?: string | null; year?: number | string | null; source_url?: string | null; rights_basis?: string | null };

export type SdStats = {
  queries?: number;
  chunks?: number;
  unknown_source?: number;
  excluded?: Record<string, number>;
  /** Готовые подписи причин отбора от сервера: {код: подпись} */
  excluded_labels?: Record<string, string>;
  by_status?: Record<string, number>;
  facts?: number;
  rows?: number;
};

export type SdLabCheck = { summary?: SdSummary; text_remarks?: string[]; calc_remarks?: string[] };

export type SdDraft = SdBrief & {
  rows: SdRow[];
  frontmatter: Record<string, unknown>;
  body_md: string;
  sources: SdSource[];
  stats: SdStats;
  calc_spec?: Record<string, unknown> | null;
  lab_check?: SdLabCheck | null;
  lab_checked_by?: string | null;
  decision_note?: string | null;
};

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

export const DRAFT_STATUS: Record<SdStatus, [string, Tone]> = {
  draft: ["черновик", "accent"],
  returned: ["возвращён", "warning"],
  approved: ["одобрен", "success"],
  rejected: ["отклонён", "neutral"],
};

export const TOPIC_STATE: Record<SdTopicState, [string, Tone]> = {
  available: ["свободна", "success"],
  draft_open: ["есть черновик", "accent"],
  duplicate: ["уже есть на сайте", "neutral"],
  excluded: ["исключена", "neutral"],
};

export const ROW_STATUS_TONE: Record<string, Tone> = {
  confirmed: "success",
  mismatch: "danger",
  incomparable: "neutral",
  single_source: "warning",
  ocr_only: "warning",
};

export const ROW_STATUS_SHORT: Record<string, string> = {
  confirmed: "сошлось в двух источниках",
  mismatch: "источники расходятся",
  incomparable: "несопоставимо",
  single_source: "один источник",
  ocr_only: "только скан",
};

export const LAB_RESULT: Record<SdLabResult, [string, Tone]> = {
  ok: ["сошлось", "success"],
  fail: ["не сошлось", "danger"],
  unknown: ["проверить не могу", "neutral"],
};

/** Подписи причин отбора приходят с сервера (stats.excluded_labels); код без подписи — нейтрально */
export const EXCLUDED_FALLBACK = "Источник не подходит";

/** Причины отбора фрагментов: «подпись — число»; коды без подписи сервера сводятся в одну нейтральную строку */
export function excludedText(excluded: Record<string, number> | undefined, labels: Record<string, string> | undefined): string[] {
  const out: string[] = [];
  let other = 0;
  for (const [code, n] of Object.entries(excluded ?? {})) {
    if (!(n > 0)) continue;
    // Сервер отдаёт неизвестный код с подписью, равной коду, — такой код показываем нейтрально
    const label = labels?.[code]?.trim();
    if (label && label !== code) out.push(`${label} — ${n.toLocaleString("ru-RU")}`);
    else other += n;
  }
  if (other) out.push(`${EXCLUDED_FALLBACK} — ${other.toLocaleString("ru-RU")}`);
  return out;
}

export const BUILD_ERROR: Record<string, string> = {
  topic_draft_open: "Тема уже занята: по ней есть открытый или одобренный черновик.",
  topic_duplicate: "Тема уже занята: такая статья есть на сайте.",
  no_confirmed_facts: "Нет ни одного факта, подтверждённого вторым независимым источником.",
  no_chunks: "Поиск ядра ничего не нашёл по теме.",
  knowledge_unavailable: "Поиск ядра недоступен. Повторите позже.",
};

export const DECIDERS = ["superadmin", "core_engineer", "knowledge_trainer"];
export const canDecideDraft = (roles: readonly string[] | undefined) => !!roles?.some((r) => DECIDERS.includes(r));
/** «Собрать черновик» — те же роли, что и решение */
export const canBuildDraft = canDecideDraft;

export const actorLabel = (v: string | null | undefined) => (!v ? "—" : v === "agent:knowledge_analyst" ? "Аналитик ядра знаний" : v === "agent:lab_engineer" ? "ИИ-инженер Лаборатории" : v);

export const summaryText = (s: SdSummary | null | undefined) => `сошлось\u00a0${s?.ok ?? 0} · не сошлось\u00a0${s?.fail ?? 0} · проверить не могу\u00a0${s?.unknown ?? 0}`;

const nf = (n: number) => n.toLocaleString("ru-RU", { maximumFractionDigits: 2 });

/** Условия строки: «300 К» / «300–400 К», агрегатное состояние, режим */
export function conditionsText(r: SdRow): string {
  const parts: string[] = [];
  const t = r.temperature_K;
  if (t?.length) parts.push(t.length > 1 && t[1] !== t[0] ? `${nf(t[0])}–${nf(t[1])} К` : `${nf(t[0])} К`);
  if (r.state_name) parts.push(r.state_name);
  if (r.regime) parts.push(r.regime === "heating" ? "нагрев" : r.regime === "cooling" ? "охлаждение" : r.regime);
  return parts.join(", ") || "—";
}

export const pagesText = (v: SdValue) => (v.page == null ? null : v.page_end != null && v.page_end !== v.page ? `с.\u00a0${v.page}\u2060–\u2060${v.page_end}` : `с.\u00a0${v.page}`);

/** Строку закрывает человек перед одобрением — решает сервер (needs_closing): статус не «подтверждено» или проверка не «сошлось» */
export const isFlagged = (r: SdRow) => r.needs_closing ?? (r.status !== "confirmed" || (!!r.lab && r.lab.result !== "ok"));

/** body_md приходит с frontmatter — для предпросмотра его убираем */
export const stripFrontmatter = (md: string) => md.replace(/^---\n[\s\S]*?\n---\n?/, "").replace(/^\s+/, "");

/** Закрытые человеком помеченные строки: хранятся в браузере до решения, при одобрении уходят в причину */
const closedKey = (id: string) => `zapusk.admin.sd.closed.${id}`;
export function loadClosed(id: string): string[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(closedKey(id)) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
export const saveClosed = (id: string, ids: string[]) => sessionStorage.setItem(closedKey(id), JSON.stringify(ids));

/** Выгрузка md: имя из Content-Disposition, путь в репозитории сайта — из X-Spravochnik-Path */
export async function exportDraft(id: string, fallbackName: string): Promise<{ filename: string; path: string | null }> {
  const response = await send(`${SD_BASE}/drafts/${encodeURIComponent(id)}/export`);
  const cd = response.headers.get("Content-Disposition") ?? "";
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd);
  const filename = m ? decodeURIComponent(m[1]) : fallbackName;
  const blob = await response.blob();
  const href = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return { filename, path: response.headers.get("X-Spravochnik-Path") };
}

/* Раздел показывается, только если сервер успешно ответил на /topics. 404 (раздел выключен или его ещё нет),
   нет прав, сбой сети — пункта меню и экрана нет. Успех и 404 запоминаются на вкладку для этого набора ролей;
   после сбоя следующая проверка спросит сервер заново. Смена пользователя с другими ролями — новая проверка. */
type Probe = "on" | "off" | "fail";
let probe: Promise<Probe> | null = null;
let probeKey = "";
let known: Probe | null = null;
const listeners = new Set<(v: Probe) => void>();

function runProbe(key: string, force = false): Promise<Probe> {
  if (key !== probeKey) {
    probeKey = key;
    probe = null;
    known = null;
  }
  if (force && known === "fail") probe = null;
  if (!probe) {
    const p: Promise<Probe> = api<SdTopics>(`${SD_BASE}/topics`)
      .then((): Probe => "on")
      .catch((e: unknown): Probe => {
        if (e instanceof ApiError && (e.status === 404 || e.status === 403 || e.code === "feature_disabled")) return "off";
        // Не запоминаем временный сбой: следующий экран спросит ещё раз
        if (probe === p) probe = null;
        return "fail";
      })
      .then((v) => {
        if (key === probeKey) {
          known = v;
          listeners.forEach((f) => f(v));
        }
        return v;
      });
    probe = p;
  }
  return probe;
}

/** Отметить, что раздел выключен (экран получил 404 feature_disabled) */
export function markDraftsDisabled() {
  known = "off";
  probe = Promise.resolve("off");
  listeners.forEach((f) => f("off"));
}

/** Состояние раздела для экранов: null — проверяем; "fail" — временный сбой, можно повторить */
export function useDraftsAccess(roles: readonly string[] | undefined): { v: Probe | null; retry: () => void } {
  const allowed = canAccess(roles, "spravochnik_drafts");
  const key = [...(roles ?? [])].sort().join(",");
  // Ответ запоминаем вместе с набором ролей: после смены пользователя старый ответ не показывается
  const [st, setSt] = useState<{ key: string; v: Probe | null }>(() => ({ key, v: key === probeKey ? known : null }));
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!allowed) return;
    let alive = true;
    const f = (x: Probe) => alive && setSt({ key, v: x });
    listeners.add(f);
    runProbe(key, tick > 0).then(f);
    return () => {
      alive = false;
      listeners.delete(f);
    };
  }, [allowed, key, tick]);
  const retry = useCallback(() => {
    setSt({ key, v: null });
    setTick((t) => t + 1);
  }, [key]);
  const v = st.key === key ? st.v : null;
  return { v: allowed ? v : "off", retry };
}

/** null — ещё проверяем; false — раздела нет, нет прав или сбой; true — показать */
export function useDraftsEnabled(roles: readonly string[] | undefined): boolean | null {
  const { v } = useDraftsAccess(roles);
  return v === null ? null : v === "on";
}
