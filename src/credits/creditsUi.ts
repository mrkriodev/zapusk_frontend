import type { CapabilityFeatures } from "../types/apiTypes/CapabilityTypes";
import type { CreditEntry, CreditLedgerItem, CreditLotKind, CreditsInsufficient } from "../types/apiTypes/CreditsTypes";
import { getLocale, t } from "../i18n/i18n";

/** Раздел «Кредиты» в профиле — только при features.credits_visible (= CREDITS_LEDGER && CREDITS_ESTIMATE_VISIBLE)
 *  и visible в /credits/balance (credits_ledger.md, раздел 5). Старый сервер без поля — раздела нет. */
export const creditsSectionEnabled = (features: CapabilityFeatures | null | undefined) => features?.credits_visible === true;

/** Суммы — numeric(14,3): у генерации целые, у диалога по токенам (позже) дробные */
export const formatAmount = (value: number) => value.toLocaleString(getLocale(), { maximumFractionDigits: 3 });
export const signedAmount = (value: number) => (value > 0 ? `+${formatAmount(value)}` : value < 0 ? `−${formatAmount(-value)}` : "0");

const ENTRY: Record<CreditEntry, string> = {
  grant: "Начисление",
  reserve: "Резерв",
  charge: "Списание",
  release: "Возврат резерва",
  expire: "Сгорание",
  adjust: "Корректировка",
};
export const entryLabel = (entry: CreditEntry) => t(ENTRY[entry] ?? entry);

const KIND: Record<CreditLotKind, string> = {
  bonus: "Бонус",
  promo: "Промокод",
  subscription: "Подписка",
  pack: "Пакет",
  adjust: "Корректировка",
};
export const lotKindLabel = (kind: CreditLotKind) => t(KIND[kind] ?? kind);

const OPERATION: Record<string, string> = {
  "generation.assembly": "Генерация сборки",
  "generation.component": "Генерация детали",
};
export const operationLabel = (operation: string | null | undefined) =>
  operation ? (OPERATION[operation] ? t(OPERATION[operation]) : operation) : null;

/** Списание по факту: charge хранит 0, факт — в resources.fact */
export const chargeFact = (item: CreditLedgerItem) => (item.entry === "charge" ? item.resources?.fact ?? null : null);

export const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString(getLocale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
export const formatDate = (iso: string) => new Date(iso).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric" });

type Detail = Partial<Omit<CreditsInsufficient, "code">> & { code?: string };

/** Ошибка запуска по кредитам (5.4). 402 credits_insufficient показываем только при features.credits_enforced
 *  (без ENFORCE сервер его и не шлёт); покупки пока нет — текст без кнопки. 503 credits_unavailable — сбой учёта. */
export function creditsErrorText(error: unknown, features: CapabilityFeatures | null | undefined): string | null {
  const e = error as { status?: unknown; data?: { detail?: Detail } } | null;
  const d = e?.data?.detail;
  if (!d || typeof d !== "object") return null;
  if (e?.status === 402 && d.code === "credits_insufficient" && features?.credits_enforced === true) {
    if (typeof d.required === "number" && typeof d.available === "number") {
      return t("Не хватает кредитов: для запуска нужно {required}, доступно {available}. Генерация не запущена, лимит тарифа не израсходован.",
        { required: formatAmount(d.required), available: formatAmount(d.available) });
    }
    return t("Не хватает кредитов для запуска. Генерация не запущена, лимит тарифа не израсходован.");
  }
  if (e?.status === 503 && d.code === "credits_unavailable") {
    return t("Учёт кредитов временно недоступен. Генерация не запущена — попробуйте ещё раз через минуту.");
  }
  return null;
}
