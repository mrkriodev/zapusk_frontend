import type { CapabilityFeatures } from "../../types/apiTypes/CapabilityTypes";
import type { LaunchDuration, LaunchEstimate, LaunchQuota } from "../../types/apiTypes/LaunchEstimateTypes";
import { getLang, getLocale, t } from "../../i18n/i18n";

/** Сервер с C4 (zapusk #226) отдаёт в /capabilities features.credits_estimate_visible (true/false). Нет поля —
 *  старый сервер: оценку не запрашиваем, интерфейс прежний. */
export const supportsLaunchEstimate = (features: CapabilityFeatures | null | undefined) =>
  Boolean(features && "credits_estimate_visible" in features);

/** Кредиты — только при флаге CREDITS_ESTIMATE_VISIBLE (по умолчанию выкл., пока цены не утверждены) */
export const creditsVisible = (features: CapabilityFeatures | null | undefined, estimate: LaunchEstimate | undefined) =>
  features?.credits_estimate_visible === true && estimate?.credits?.visible !== false && estimate?.credits?.min != null;

const num = (value: number, digits = 0) => value.toLocaleString(getLocale(), { maximumFractionDigits: digits });

/** 45 → «45 с», 95 → «1,5 мин», 240 → «4 мин», 900 → «15 мин» */
export function formatSeconds(seconds: number): string {
  if (seconds < 60) return t("{n} с", { n: num(Math.max(1, Math.round(seconds))) });
  const minutes = seconds / 60;
  const rounded = minutes < 10 ? Math.round(minutes * 2) / 2 : Math.round(minutes);
  return t("{n} мин", { n: num(rounded, 1) });
}

export const formatCredits = (value: number) => num(value);

/** «Срок: ~1,5 мин, до 4 мин» */
export function durationText(duration: LaunchDuration): string {
  return t("Срок: ~{p50}, до {p95}", { p50: formatSeconds(duration.p50_s), p95: formatSeconds(duration.p95_s) });
}

/** «перед вами 1 задача» — русские формы множественного числа; en/zh — своим словарём */
export function queueText(ahead: number): string {
  const lang = getLang();
  if (lang === "ru") {
    const mod10 = ahead % 10, mod100 = ahead % 100;
    const form = mod10 === 1 && mod100 !== 11 ? "задача" : mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14) ? "задачи" : "задач";
    return `перед вами ${ahead} ${form}`;
  }
  return ahead === 1 ? t("перед вами 1 задача") : t("перед вами {n} задач", { n: ahead });
}

const LIMIT_REASONS = new Set(["generation_limit_reached", "token_limit_reached"]);

/** Лимит тарифа исчерпан — «Подтвердить и запустить» неактивна; кредиты кнопку не блокируют никогда.
 *  Гость (auth_required) и FREE (plan_required) — по-прежнему заменой кнопки (AccessSlot, T132). */
export const quotaBlocksLaunch = (quota: LaunchQuota | null | undefined) =>
  Boolean(quota && quota.allowed === false && LIMIT_REASONS.has(String(quota.reason)));

const BLOCKED_TEXT: Record<string, string> = {
  generation_limit_reached: "Генерации на текущем тарифе закончились. Расширьте тариф, чтобы запустить генерацию.",
  token_limit_reached: "Лимит токенов тарифа исчерпан. Расширьте тариф, чтобы запустить генерацию.",
};

/** Текст — словарём по коду reason на всех языках (ревью #271); quota.message сервера (по-русски) — запасной
 *  вариант для неизвестного кода и только на ru. */
export function quotaBlockedText(quota: LaunchQuota): string {
  const known = quota.reason ? BLOCKED_TEXT[quota.reason] : undefined;
  if (known) return t(known);
  if (getLang() === "ru" && quota.message) return quota.message;
  return t(BLOCKED_TEXT.generation_limit_reached);
}

/** «Сейчас: 1 генерация из лимита тарифа (останется 16 из 20)» */
export function quotaText(quota: LaunchQuota): string | null {
  if (!quota.allowed) return null;
  if (!quota.enforced) return t("Сейчас: 1 генерация, лимиты тарифа пока не применяются");
  const left = quota.limit != null && quota.after != null ? Math.max(0, quota.limit - quota.after) : null;
  const ofLimit = left != null ? ` ${t("(останется {left} из {limit})", { left, limit: quota.limit ?? 0 })}` : "";
  switch (quota.source) {
    case "plan": return t("Сейчас: 1 генерация из лимита тарифа") + ofLimit;
    case "team": return t("Сейчас: 1 генерация из квоты «Бюро»") + ofLimit;
    case "welcome": return t("Сейчас: 1 приветственная генерация (останется {left})", { left: Math.max(0, (quota.welcome_left ?? 1) - 1) });
    case "pack": return t("Сейчас: 1 генерация из пакета");
    case "extra": return t("Сейчас: 1 дополнительная генерация (останется {left})", { left: Math.max(0, (quota.extra_left ?? 1) - 1) });
    default: return t("Сейчас: 1 генерация");
  }
}
