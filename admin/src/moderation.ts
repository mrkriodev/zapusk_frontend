import { useEffect, useSyncExternalStore } from "react";
import { api } from "./api";
import type { Decision, ExportClass, FieldKey, ListingLang, ListingLicense, ListingStatus, ModerationReason, QueueCounts } from "./types";

/* ---------- Подписи ---------- */

export const LISTING_STATUS: Record<ListingStatus, [string, "neutral" | "success" | "danger" | "warning" | "accent"]> = {
  pending: ["На проверке", "accent"],
  changes_requested: ["На доработке", "warning"],
  rejected: ["Отклонена", "danger"],
  published: ["Опубликована", "success"],
  withdrawn: ["Отозвана автором", "neutral"],
  unpublished: ["Снята с публикации", "neutral"],
  hidden_claim: ["Скрыта по заявлению", "neutral"],
};

export const DECISIONS: Record<Decision, string> = {
  publish: "Опубликовать",
  changes: "На доработку",
  reject: "Отклонить",
  export_review: "Передать в экспортный контроль",
};

export const DECISION_DONE: Record<string, string> = {
  publish: "Опубликована",
  changes: "На доработку",
  reject: "Отклонена",
};

export const LICENSE_LABEL: Record<ListingLicense, string> = {
  personal: "Личное использование",
  commercial: "Коммерческое",
  exclusive: "Исключительные права",
};

export const LANG_LABEL: Record<ListingLang, string> = { ru: "Русский", en: "English", zh: "中文" };

export const EXPORT_CLASSES: { id: ExportClass; label: string; hint: string }[] = [
  { id: "ordinary", label: "Обычное изделие", hint: "Экспортный контроль не требуется" },
  { id: "controlled", label: "Под контролем", hint: "Продажа — только с проверкой покупателя" },
  { id: "lrd", label: "ЖРД", hint: "Допуск к ЖРД (раздел 4.6)" },
  { id: "forbidden", label: "Запрещено", hint: "Допустимо только «Отклонить»" },
];

export const FIELD_LABEL: Record<FieldKey | string, string> = {
  title: "Название",
  description: "Описание",
  license: "Лицензия",
  price: "Цена",
  price_rub: "Цена",
  preview: "Превью",
  lang: "Язык карточки",
  version: "Версия модели",
  params: "Параметры",
};

export const FIELD_KEYS: FieldKey[] = ["title", "description", "license", "price", "preview"];

export const KIND_LABEL: Record<ModerationReason["kind"], string> = { changes: "На доработку", reject: "Отклонение", both: "Оба решения" };

export const fmtRub = (n: number | null | undefined) =>
  n === null || n === undefined ? "—" : n === 0 ? "Бесплатно" : `${n.toLocaleString("ru-RU")} ₽`;

/* ---------- Срок проверки ---------- */

/** «осталось 2 дн 4 ч» / «просрочено на 5 ч». */
export function dueLabel(due: string, now = Date.now()) {
  const ms = new Date(due).getTime() - now;
  const abs = Math.abs(ms);
  const m = Math.floor(abs / 60_000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  const mm = m % 60;
  const span = d > 0 ? `${d} дн ${h} ч` : h > 0 ? `${h} ч ${mm} мин` : `${mm} мин`;
  return { overdue: ms < 0, text: ms < 0 ? `просрочено на ${span}` : `осталось ${span}`, soon: ms >= 0 && ms < 8 * 3600_000 };
}

/** Тикает раз в минуту — таймеры срока обновляются без перезагрузки. */
let nowTick = Date.now();
const tickListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
export function useNow() {
  return useSyncExternalStore(
    (cb) => {
      tickListeners.add(cb);
      if (!timer) {
        timer = setInterval(() => {
          nowTick = Date.now();
          tickListeners.forEach((l) => l());
        }, 30_000);
      }
      return () => {
        tickListeners.delete(cb);
        if (!tickListeners.size && timer) {
          clearInterval(timer);
          timer = null;
        }
      };
    },
    () => nowTick,
  );
}

/* ---------- Счётчик в меню ---------- */

let counts: QueueCounts | null = null;
const countListeners = new Set<() => void>();
let inflight = false;

export async function refreshModerationCounts() {
  if (inflight) return;
  inflight = true;
  try {
    const r = await api<{ counters: QueueCounts }>("/admin/moderation/queue", { query: { status: "pending", limit: 1 } });
    counts = r.counters;
    countListeners.forEach((l) => l());
  } catch {
    /* счётчик не критичен */
  } finally {
    inflight = false;
  }
}

export function useModerationCounts(enabled: boolean) {
  const value = useSyncExternalStore(
    (cb) => {
      countListeners.add(cb);
      return () => {
        countListeners.delete(cb);
      };
    },
    () => counts,
  );
  useEffect(() => {
    if (!enabled) return;
    void refreshModerationCounts();
    const id = setInterval(() => void refreshModerationCounts(), 60_000);
    return () => clearInterval(id);
  }, [enabled]);
  return enabled ? value : null;
}

/* ---------- Предпросмотр уведомления автору ---------- */
// Текст пишет сервер на языке заявки; здесь — тот же шаблон для предпросмотра.

const TPL: Record<ListingLang, { title: Record<string, string>; reasons: string; comment: string; fields: string; link: string; field: Record<FieldKey, string> }> = {
  ru: {
    title: {
      publish: "Модель «{t}» опубликована",
      changes: "Модель «{t}» нужно доработать",
      reject: "Модель «{t}» не прошла проверку",
    },
    reasons: "Причины",
    comment: "Комментарий модератора",
    fields: "Замечания к полям",
    link: "Открыть в «Моих объектах»",
    field: { title: "Название", description: "Описание", license: "Лицензия", price: "Цена", preview: "Превью" },
  },
  en: {
    title: {
      publish: "Your model “{t}” is published",
      changes: "Your model “{t}” needs changes",
      reject: "Your model “{t}” was rejected",
    },
    reasons: "Reasons",
    comment: "Moderator comment",
    fields: "Field notes",
    link: "Open in My objects",
    field: { title: "Title", description: "Description", license: "License", price: "Price", preview: "Preview" },
  },
  zh: {
    title: {
      publish: "您的模型“{t}”已发布",
      changes: "您的模型“{t}”需要修改",
      reject: "您的模型“{t}”未通过审核",
    },
    reasons: "原因",
    comment: "审核员意见",
    fields: "字段意见",
    link: "在“我的对象”中打开",
    field: { title: "名称", description: "描述", license: "许可", price: "价格", preview: "预览" },
  },
};

export const PUBLISH_BODY: Record<ListingLang, string> = {
  ru: "Модель прошла проверку и допущена в каталог Моделплейса.",
  en: "Your model passed review and is now listed in Modelplace.",
  zh: "您的模型已通过审核，并已上架模型市场。",
};

export function reasonText(r: ModerationReason, lang: ListingLang) {
  return (lang === "en" ? r.text_en : lang === "zh" ? r.text_zh : r.text_ru) || r.text_ru;
}

export function notificationPreview(opts: {
  decision: "publish" | "changes" | "reject";
  lang: ListingLang;
  title: string;
  reasons: ModerationReason[];
  comment: string;
  fieldComments: Partial<Record<FieldKey, string>>;
}) {
  const tpl = TPL[opts.lang] ?? TPL.ru;
  const title = tpl.title[opts.decision].replace("{t}", opts.title);
  const lines: string[] = [];
  if (opts.decision === "publish") lines.push(PUBLISH_BODY[opts.lang]);
  if (opts.reasons.length) {
    lines.push(`${tpl.reasons}:`);
    for (const r of opts.reasons) lines.push(`• ${reasonText(r, opts.lang)}`);
  }
  const fc = Object.entries(opts.fieldComments).filter(([, v]) => v?.trim());
  if (fc.length) {
    lines.push(`${tpl.fields}:`);
    for (const [k, v] of fc) lines.push(`• ${tpl.field[k as FieldKey] ?? k}: ${v!.trim()}`);
  }
  if (opts.comment.trim()) lines.push(`${tpl.comment}: ${opts.comment.trim()}`);
  return { title, body: lines.join("\n"), link: tpl.link };
}
