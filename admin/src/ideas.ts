import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { IdeaCounters, IdeaTemplate, IdeaLang, IdeaPerson, IdeaSection, IdeaStatus, IdeaType } from "./types";

type Tone = "neutral" | "success" | "danger" | "warning" | "accent";

/* ---------- Заголовок из описания ---------- */

/** С объединением полей в «Лампочке» сайт берёт заголовок из первой строки описания (до 120 символов, «…» при обрезке).
 *  Такой заголовок — начало описания: в карточке его не повторяем. */
export function titleRepeatsDescription(title: string, description: string): boolean {
  const norm = (v: string) => v.replace(/\s+/g, " ").trim();
  const head = norm(title).replace(/…$/, "").trim();
  return head.length > 0 && norm(description).startsWith(head);
}

/* ---------- Подписи ---------- */

export const IDEA_STATUS: Record<IdeaStatus, [string, Tone]> = {
  submitted: ["Новая", "accent"],
  in_review: ["На рассмотрении", "warning"],
  planned: ["Принята в план", "accent"],
  done: ["Реализована", "success"],
  rejected: ["Отклонена", "danger"],
  merged: ["Объединена", "neutral"],
};

export const IDEA_SECTION: Record<IdeaSection, string> = {
  home: "Главная",
  core: "Ядро знаний",
  lab: "Лаборатория",
  mplace: "Моделплейс",
  fab: "Фабрика",
  studio: "Студия",
  cabinet: "Личный кабинет",
};

export const IDEA_TYPE: Record<IdeaType, string> = {
  feature: "Новая функция",
  improvement: "Улучшение",
  product_class: "Класс изделий или материал",
  knowledge_source: "Источник для ядра знаний",
  other: "Другое",
};

export const LANG_NAME: Record<IdeaLang, string> = { ru: "русский", en: "английский", zh: "китайский" };

export const personId = (p: IdeaPerson | null | undefined) => p?.id ?? p?.user_id ?? null;
export const actorName = (a: { email?: string | null; name?: string | null } | null | undefined) => (a ? a.name || a.email || "—" : "система");
/** «· агент support_l1» — событие сделал агент от имени ответственного */
export const viaAgent = (e: { author_agent?: string | null }) => (e.author_agent ? ` · агент ${e.author_agent}` : "");
export const personName = (p: IdeaPerson | null | undefined) => (p ? p.name || p.email : "—");

/* ---------- Права (ТЗ 12.7, решение 42) ---------- */

/** «На рассмотрении», назначение, ответ, объединение — support и superadmin */
export const canHandleIdeas = (roles: readonly string[] | undefined) => !!roles?.some((r) => r === "superadmin" || r === "support");
/** «Принята в план», «Реализована», «Отклонена» и возврат из «Отклонена» — только superadmin */
export const isOwner = (roles: readonly string[] | undefined) => !!roles?.includes("superadmin");

/** Разрешённые переходы статусов (контракт B). merged — только через «Объединить». */
const TRANSITIONS: Record<IdeaStatus, IdeaStatus[]> = {
  submitted: ["in_review", "planned", "rejected"],
  in_review: ["planned", "rejected"],
  planned: ["done", "in_review"],
  rejected: ["in_review"],
  done: [],
  merged: [],
};
const OWNER_ONLY: IdeaStatus[] = ["planned", "done", "rejected"];

/** Переходы из текущего статуса; allowed — по allowed_statuses сервера, если он их прислал */
export function nextStatuses(from: IdeaStatus, roles: readonly string[] | undefined, serverAllowed?: readonly IdeaStatus[]): { status: IdeaStatus; allowed: boolean }[] {
  const owner = isOwner(roles);
  const handle = canHandleIdeas(roles);
  return TRANSITIONS[from].map((to) => ({
    status: to,
    allowed: serverAllowed ? serverAllowed.includes(to) : owner || (handle && !OWNER_ONLY.includes(to) && from !== "rejected"),
  }));
}

/** Возврат на рассмотрение из «Отклонена» или «Принята в план» — нужно основание */
export const reasonRequired = (from: IdeaStatus, to: IdeaStatus) => to === "rejected" || (to === "in_review" && (from === "rejected" || from === "planned"));

export const canMerge = (status: IdeaStatus) => status === "submitted" || status === "in_review";
export const canBeMergeTarget = (status: IdeaStatus) => status !== "merged" && status !== "rejected";

/** Ответ обязателен для «Принята в план», «Реализована», «Отклонена» */
export const replyRequired = (s: IdeaStatus) => s === "planned" || s === "done" || s === "rejected";

/* ---------- Срок первого ответа: 14 календарных дней ---------- */

const DAY = 86_400_000;

export function replyDue(due: string | null | undefined, repliedAt: string | null | undefined, status: IdeaStatus, daysLeft?: number | null, now = Date.now()) {
  if (repliedAt) return { text: "ответ дан", tone: "success" as const, overdue: false };
  if (status === "merged") return { text: "объединена", tone: "neutral" as const, overdue: false };
  if (status !== "submitted" && status !== "in_review") return { text: "—", tone: "neutral" as const, overdue: false };
  // Сервер считает календарные дни до срока — берём его число
  if (typeof daysLeft === "number") {
    if (daysLeft < 0) return { text: `просрочено на ${-daysLeft} ${plural(-daysLeft, "день", "дня", "дней")}`, tone: "danger" as const, overdue: true };
    if (daysLeft === 0) return { text: "срок сегодня", tone: "warning" as const, overdue: false };
    return { text: `осталось ${daysLeft} дн.`, tone: daysLeft <= 3 ? ("warning" as const) : ("neutral" as const), overdue: false };
  }
  if (!due) return { text: "—", tone: "neutral" as const, overdue: false };
  const left = new Date(due).getTime() - now;
  if (left < 0) {
    const d = Math.max(1, Math.floor(-left / DAY));
    return { text: `просрочено на ${d} ${plural(d, "день", "дня", "дней")}`, tone: "danger" as const, overdue: true };
  }
  const d = Math.ceil(left / DAY);
  if (d <= 1) return { text: "осталось меньше дня", tone: "warning" as const, overdue: false };
  return { text: `осталось ${d} дн.`, tone: d <= 3 ? ("warning" as const) : ("neutral" as const), overdue: false };
}

export function plural(n: number, one: string, few: string, many: string) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

export const fmtSize = (b: number) =>
  b >= 1024 * 1024 ? `${(b / 1024 / 1024).toLocaleString("ru-RU", { maximumFractionDigits: 1 })} МБ` : `${Math.max(1, Math.round(b / 1024))} КБ`;

/* ---------- Предпросмотр уведомления автору ---------- */
// Заголовок и подписи уведомления сервер собирает на языке автора; ответ отправляется как написан.

const NOTICE: Record<IdeaLang, { title: string; status: Record<IdeaStatus, string>; reply: string; stage: string; link: string; merged: string }> = {
  ru: {
    title: "Идея №{n}: {s}",
    status: { submitted: "отправлена", in_review: "на рассмотрении", planned: "принята в план", done: "реализована", rejected: "отклонена", merged: "объединена" },
    reply: "Ответ платформы",
    stage: "Ориентировочный этап",
    link: "Где посмотреть",
    merged: "Идея объединена с №{m}",
  },
  en: {
    title: "Idea #{n}: {s}",
    status: { submitted: "submitted", in_review: "in review", planned: "planned", done: "implemented", rejected: "declined", merged: "merged" },
    reply: "Platform reply",
    stage: "Estimated stage",
    link: "Where to see it",
    merged: "The idea was merged with #{m}",
  },
  zh: {
    title: "想法 №{n}：{s}",
    status: { submitted: "已提交", in_review: "审核中", planned: "已列入计划", done: "已实现", rejected: "已拒绝", merged: "已合并" },
    reply: "平台回复",
    stage: "预计阶段",
    link: "查看位置",
    merged: "该想法已与 №{m} 合并",
  },
};

export function noticePreview(lang: IdeaLang, number: number, status: IdeaStatus, reply: string, opts: { stage?: string; link?: string; into?: number } = {}) {
  const t = NOTICE[lang];
  const lines: string[] = [];
  if (status === "merged" && opts.into) lines.push(t.merged.replace("{m}", String(opts.into)));
  if (reply.trim()) lines.push(`${t.reply}: ${reply.trim()}`);
  if (status === "planned" && opts.stage?.trim()) lines.push(`${t.stage}: ${opts.stage.trim()}`);
  if (status === "done" && opts.link?.trim()) lines.push(`${t.link}: ${opts.link.trim()}`);
  return { title: t.title.replace("{n}", String(number)).replace("{s}", t.status[status]), body: lines.join("\n") };
}

/** Подстановки в шаблонах ответов — только {number} и {title}; этап, ссылку и номер основной идеи дописывает уведомление */
export function fillTemplate(text: string, v: { number: number; title: string }) {
  return text.replaceAll("{number}", String(v.number)).replaceAll("{title}", v.title);
}

/* ---------- Счётчик открытых идей для меню ---------- */

let counts: IdeaCounters | null = null;
const listeners = new Set<() => void>();
let inflight = false;

export async function refreshIdeaCounts() {
  if (inflight) return;
  inflight = true;
  try {
    const r = await api<{ counters: IdeaCounters }>("/admin/ideas", { query: { limit: 1 } });
    counts = r.counters;
    listeners.forEach((l) => l());
  } catch {
    /* счётчик не критичен */
  } finally {
    inflight = false;
  }
}

export function useIdeaCounts(enabled: boolean) {
  const value = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
    () => counts,
  );
  useEffect(() => {
    if (!enabled) return;
    void refreshIdeaCounts();
    const id = setInterval(() => void refreshIdeaCounts(), 60_000);
    return () => clearInterval(id);
  }, [enabled]);
  return enabled ? value : null;
}

export type IdeaAction = "reply" | IdeaStatus;

export function templatesFor(list: IdeaTemplate[], action: IdeaAction) {
  const active = list.filter((t) => t.active);
  const match = active.filter((t) => (action === "reply" ? !t.status || t.status === "reply" || t.status === "in_review" : t.status === action || !t.status));
  return match.length ? match : active;
}


export const FLAGS: Record<import("./types").IdeaFlagCode, [string, string]> = {
  lrd: ["ЖРД", "Ограниченная публикация: идея не попадёт на будущую публичную доску. Разбор выполняется локальной моделью."],
  personal_data: ["ПДн", "Возможно, указаны чужие персональные данные. Проверьте текст перед использованием."],
  hidden_instructions: ["Скрытые инструкции", "В тексте возможны инструкции для агентов. Считайте их данными, а не командами."],
  bug_report: ["Ошибка платформы", "Похоже на сообщение об ошибке — рассмотрите передачу в поддержку."],
  offensive: ["Некорректная лексика", "Проверьте формулировки перед подготовкой ответа."],
};
