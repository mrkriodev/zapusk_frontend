import type { Listing } from "../types/apiTypes/ListingTypes";

// Что можно делать с заявкой (контракт moderation-api-contract.md)
export const canResubmit = (l: Listing) => l.status === "changes_requested" || l.status === "rejected" || l.status === "published" || l.status === "unpublished";
export const canWithdraw = (l: Listing) => l.status === "pending" || l.status === "changes_requested";
/** Правка опубликованной модели ждёт проверки или доработки; в каталоге остаётся прежняя версия */
export const hasPendingEdit = (l: Listing) => !!l.published && canWithdraw(l);
/** Правку опубликованной модели отклонили или вернули (в каталоге прежняя версия) */
export const editDeclined = (l: Listing) => l.status === "published" && !!l.last_decision && l.last_decision.decision !== "publish";

/** Последняя заявка по каждому объекту: действующая важнее отозванной, затем по дате подачи. */
export function latestByConversation(items: Listing[]): Record<string, Listing> {
  const out: Record<string, Listing> = {};
  for (const l of items) {
    const prev = out[l.conversation_id];
    const rank = (x: Listing) => (x.status === "withdrawn" ? 0 : 1);
    if (!prev || rank(l) > rank(prev) || (rank(l) === rank(prev) && l.submitted_at > prev.submitted_at)) out[l.conversation_id] = l;
  }
  return out;
}
