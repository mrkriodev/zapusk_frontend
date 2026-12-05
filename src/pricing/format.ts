import { getLocale, t } from "../i18n/i18n";

export const fmt = (n: number) => n.toLocaleString(getLocale());
export const compact = (n: number) => new Intl.NumberFormat(getLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** Сумма в рублях на языке сайта: «1 990 ₽», «₽1,990» */
export const rub = (n: number) => t("{n} ₽", { n: fmt(n) });
