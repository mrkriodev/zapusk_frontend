import { getLocale, t } from "../i18n/i18n";

export const fmt = (n: number) => n.toLocaleString(getLocale());
export const compact = (n: number) => new Intl.NumberFormat(getLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** Сумма в рублях на языке сайта: «1 990 ₽», «₽1,990» */
export const rub = (n: number) => t("{n} ₽", {
  n: Number.isInteger(n) ? fmt(n) : n.toLocaleString(getLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
});
/** T179: деньги в копейках (основное поле) или в рублях — в рубли для показа */
export const rubles = (kopecks?: number | null, rubVal?: number | null): number =>
  kopecks != null ? kopecks / 100 : rubVal ?? 0;
