import { getLang, getLocale, t } from "../i18n/i18n";

export const fmt = (n: number) => n.toLocaleString(getLocale());
export const compact = (n: number) => new Intl.NumberFormat(getLocale(), { notation: "compact", maximumFractionDigits: 1 }).format(n);
/** Сумма в рублях на языке сайта: «1 990 ₽», «₽1,990» */
export const rub = (n: number) => t("{n} ₽", { n: fmt(n) });

export type Forms = [one: string, few: string, many: string];
/** Склонение: по-русски три формы, в en — одна или «много», в zh форма одна (перевод «много») */
export function plural(n: number, forms: Forms, vars: Record<string, string> = {}): string {
  const lang = getLang();
  const rule = new Intl.PluralRules(lang === "ru" ? "ru-RU" : lang).select(n);
  const form = lang === "ru" ? (rule === "one" ? forms[0] : rule === "few" ? forms[1] : forms[2]) : rule === "one" ? forms[0] : forms[2];
  return t(form, { ...vars, n: fmt(n) });
}
