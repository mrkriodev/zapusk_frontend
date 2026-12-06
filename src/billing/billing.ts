import type { AccountPlans, PlanInfo } from "../types/apiTypes/BillingTypes";

export const SEAT_ADDON = "bureau_seat";
export const PACK_ADDON = "generation_pack";

/** Месячный тариф: автопродление можно предложить (у PRO год и пакетов — нет) */
//   Сервер отдаёт autorenew у каждого тарифа (true у start/pro/bureau при включённом флаге, у pro_year — false);
//   нет поля — запасной вариант по сроку (до 31 дня).
export const canAutorenew = (p: PlanInfo, data?: AccountPlans) =>
  data?.autorenew_available !== false && Boolean(p.paid) && (p.autorenew ?? p.autorenew_available ?? (p.total_days ?? p.period_days ?? 0) <= 31);


/** Ссылки из ответа сервера бывают абсолютными (https://zapusk.io/legal/offer#autorenewal):
 *  свой сайт открываем внутренним маршрутом, чужой адрес оставляем как есть */
export function sitePath(url: string): string {
  try {
    const u = new URL(url, window.location.origin);
    const own = u.origin === window.location.origin || /(^|\.)zapusk\.io$/.test(u.hostname);
    return own ? `${u.pathname}${u.search}${u.hash}` : url;
  } catch {
    return url;
  }
}
