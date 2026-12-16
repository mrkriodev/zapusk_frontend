import type { Lang } from "../../i18n/i18n";
import type { DialogDraft } from "../../types/apiTypes/DialogTypes";
import { t } from "../../i18n/i18n";

/** B2: подписи вариантов по kind (сервер отдаёт label по-русски) — ключи словаря интерфейса. */
export const KIND_LABELS: Record<string, string> = {
  base: "Как задано",
  isp: "Больше Isp",
  light: "Легче",
  margin: "С запасом",
  fix: "Исправить черновик",
};

export const PENDING_POLL_MS = 1500;
/** ≈ 30 с повторов при status=pending, дальше — «Повторить» */
export const MAX_PENDING_POLLS = 20;

/** HTTP-статус и detail.code ошибки RTK Query (FastAPI: {detail: {code, …}}). */
export function errorCode(error: unknown): { status?: number; code?: string } {
  if (!error || typeof error !== "object" || !("status" in error)) return {};
  const status = typeof error.status === "number" ? error.status : undefined;
  const data = "data" in error ? (error.data as { detail?: unknown } | undefined) : undefined;
  const detail = data?.detail;
  const code = detail && typeof detail === "object" && "code" in detail && typeof detail.code === "string" ? detail.code : undefined;
  return { status, code };
}

// Причины приходят с сервера по-русски и с подстановками (число вариантов, что не прошло). На ru — как есть,
// на en/zh — по смыслу, без русского текста.
export function emptyReason(reason: string | null | undefined, lang: Lang): string {
  const text = (reason ?? "").trim();
  if (lang === "ru" && text) return text;
  if (/вами/.test(text)) return t("Все параметры, которые можно менять, заданы вами. Измените параметр, чтобы увидеть варианты.");
  if (/^ни один/.test(text)) return t("Ни один из вариантов не проходит проверку.");
  return t("Других допустимых вариантов нет.");
}

export function unavailableReason(reason: string | null | undefined, lang: Lang): string {
  const text = (reason ?? "").trim();
  if (lang === "ru" && text) return text;
  if (/только для сборки/.test(text)) return t("Варианты есть только для сборки ЖРД.");
  if (/топливо, материал и Pc/.test(text)) return t("Варианты появятся, когда в черновике будут топливо, материал и Pc.");
  return t("Варианты сейчас недоступны.");
}

/** 409 draft_revision_stale (#249): в detail — состояние диалога (dialogue.view), из него берём свежий черновик. */
export function staleDraft(error: unknown): DialogDraft | null {
  if (!error || typeof error !== "object" || !("data" in error)) return null;
  const detail = (error.data as { detail?: { code?: string; draft?: DialogDraft } } | undefined)?.detail;
  const draft = detail?.code === "draft_revision_stale" ? detail.draft : undefined;
  return draft && typeof draft.revision === "number" && draft.params && Array.isArray(draft.missing_inputs) ? draft : null;
}
