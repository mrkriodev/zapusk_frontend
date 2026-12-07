import type { Conversation } from "../../types/apiTypes/ConversationTypes";
import type { CadState } from "../../types/apiTypes/CadTypes";
import type { Listing } from "../../types/apiTypes/ListingTypes";
import type { PurchaseRequest } from "../../types/apiTypes/ModelplaceTypes";
import type { Idea } from "../../types/apiTypes/IdeaTypes";
import type { Org } from "../../types/apiTypes/FactoryTypes";

// Лента «Истории активности» собирается на клиенте из дат, которые уже отдают ручки API.
// Событие показывается, только если у него есть дата из ответа сервера; ничего не додумываем.

export type ActivityKind = "objects" | "listings" | "purchases" | "ideas" | "factory";
export type ActivityTone = "accent" | "success" | "warning" | "danger" | "neutral";

export type ActivityEvent = {
  id: string;
  kind: ActivityKind;
  /** Русская строка — ключ перевода */
  action: string;
  title: string;
  /** Номер или версия рядом с названием (№12, v3) */
  badge?: string;
  at: string;
  tone: ActivityTone;
  /** Куда ведёт событие; state — для перехода в Лабораторию к объекту */
  to: string;
  state?: { chatId: string };
};

export const ACTIVITY_KINDS: { kind: ActivityKind; label: string }[] = [
  { kind: "objects", label: "Объекты и модели" },
  { kind: "listings", label: "Моделплейс" },
  { kind: "purchases", label: "Запросы на покупку" },
  { kind: "ideas", label: "Идеи" },
  { kind: "factory", label: "Фабрика" },
];

const valid = (at: string | null | undefined): at is string => !!at && !Number.isNaN(Date.parse(at));

export function objectEvents(convs: Conversation[], versions: Record<string, CadState[]>, untitled: string): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  for (const c of convs) {
    const title = c.title?.trim() || untitled;
    const link = { to: "/lab", state: { chatId: c.id } };
    if (valid(c.created_at)) out.push({ id: `conv-${c.id}`, kind: "objects", action: "Создан объект", title, at: c.created_at, tone: "accent", ...link });
    for (const v of versions[c.id] ?? []) {
      if (!valid(v.created_at)) continue;
      out.push({
        id: `cad-${c.id}-${v.version}`, kind: "objects", action: v.version === 1 ? "Построена модель" : "Новая версия модели",
        title, badge: `v${v.version}`, at: v.created_at, tone: "accent", ...link,
      });
    }
  }
  return out;
}

const DECISION: Record<string, { action: string; tone: ActivityTone }> = {
  publish: { action: "Модель опубликована в Моделплейсе", tone: "success" },
  changes: { action: "Заявку вернули на доработку", tone: "warning" },
  reject: { action: "Заявка отклонена", tone: "danger" },
};

export function listingEvents(listings: Listing[]): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  for (const l of listings) {
    const title = l.current?.title || l.published?.title || "";
    const to = `/profile#listing-${l.id}`;
    const submitted = l.current?.submitted_at || l.submitted_at;
    if (valid(submitted)) {
      out.push({
        id: `lst-${l.id}-sub-${l.current?.n ?? 1}`, kind: "listings",
        action: (l.current?.n ?? 1) > 1 ? "Исправленная заявка отправлена в Моделплейс" : "Заявка отправлена в Моделплейс",
        title, at: submitted, tone: "accent", to,
      });
    }
    const d = l.last_decision;
    if (d && DECISION[d.decision] && valid(d.decided_at)) {
      out.push({ id: `lst-${l.id}-dec-${d.decided_at}`, kind: "listings", ...DECISION[d.decision], title, at: d.decided_at, to });
    }
    if (l.status === "withdrawn" && valid(l.current?.withdrawn_at)) {
      out.push({ id: `lst-${l.id}-wd`, kind: "listings", action: "Заявка отозвана", title, at: l.current.withdrawn_at, tone: "neutral", to });
    }
    if (valid(l.unpublished_at)) {
      out.push({ id: `lst-${l.id}-unpub`, kind: "listings", action: "Модель снята с публикации", title, at: l.unpublished_at, tone: "neutral", to });
    }
  }
  return out;
}

export function purchaseEvents(items: PurchaseRequest[], fallback: string): ActivityEvent[] {
  return items.filter((r) => valid(r.created_at)).map((r) => ({
    id: `pr-${r.id}`, kind: "purchases" as const, action: "Отправлен запрос на покупку", title: r.listing_title || fallback,
    at: r.created_at, tone: "accent" as const, to: `/modelplace/${encodeURIComponent(r.listing_id)}`,
  }));
}

export function ideaEvents(ideas: Idea[]): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  for (const i of ideas) {
    const badge = `№${i.number ?? i.id}`;
    if (valid(i.created_at)) {
      out.push({ id: `idea-${i.id}`, kind: "ideas", action: i.submitted_by_agent ? "Агент предложил идею" : "Предложена идея", title: i.title, badge, at: i.created_at, tone: "accent", to: "/account/ideas" });
    }
    if (i.reply && valid(i.reply_at)) {
      out.push({ id: `idea-${i.id}-reply`, kind: "ideas", action: "Ответ платформы на идею", title: i.title, badge, at: i.reply_at, tone: "success", to: "/account/ideas" });
    }
  }
  return out;
}

export function factoryEvents(orgs: Org[], fallback: string): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  for (const o of orgs) {
    const title = o.short_name || o.legal_name || fallback;
    const to = "/factory/vendor";
    const add = (suffix: string, at: string | null | undefined, action: string, tone: ActivityTone) => {
      if (valid(at)) out.push({ id: `org-${o.id}-${suffix}`, kind: "factory", action, title, at, tone, to });
    };
    add("created", o.created_at, "Создана заявка фабриканта", "neutral");
    add("submitted", o.submitted_at, "Заявка фабриканта отправлена на проверку", "accent");
    add("verified", o.verified_at, "Организация проверена", "success");
    add("suspended", o.suspended_at, "Организация отключена", "danger");
    add("exit", o.exit_requested_at, "Запрошен выход из платформы", "warning");
  }
  return out;
}

/** По убыванию даты; при равной дате порядок стабилен */
export const sortEvents = (events: ActivityEvent[]) =>
  [...events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
