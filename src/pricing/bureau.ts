import { t } from "../i18n/i18n";
import { compact, rub } from "./format";

import type { PricingPlan } from "./catalog";

/**
 * Доп. место «Бюро» (решение Игоря 06.12): +generations и +llm_tokens к общей квоте команды; купленное в середине
 * периода оплачивается пропорционально оставшимся дням, включая день подключения (п. 9.5 оферты), — price_rub × дни / period_days, дальше по полной цене.
 * Цифры только из каталога (src/pricing/catalog.ts) или с сервера; без seat_addon.llm_tokens токены места не показываем.
 */
export type SeatAddon = NonNullable<PricingPlan["seat_addon"]>;

export const seatTokens = (seat: SeatAddon): number | null => seat.llm_tokens ?? null;

/** Описание доп. места в JSON-LD /pricing */
export function seatLdText(seat: SeatAddon): string {
  const vars = { n: String(seat.generations), days: String(seat.period_days), price: rub(seat.price_rub) };
  const tokens = seatTokens(seat);
  const add = tokens
    ? t("+{n} генераций и +{tokens} токенов ИИ-инженера к общей квоте команды на {days} дней", { ...vars, tokens: compact(tokens) })
    : t("+{n} генераций к общей квоте команды на {days} дней", vars);
  return `${add}. ${t("В середине периода — пропорционально оставшимся дням, включая день подключения: {price} × дни / {days}, дальше по полной цене", vars)}`;
}
