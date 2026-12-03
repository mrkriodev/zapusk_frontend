import { getLocale } from "../../../i18n/i18n";

/** Число для шкалы и подсказок: 3–4 значащие цифры, без экспоненты для привычных величин */
export function fmtValue(v: number): string {
  if (!Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e7)) return v.toExponential(2);
  const digits = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 1 ? 2 : 3;
  return v.toLocaleString(getLocale(), { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export const fmtMm = (v: number) => (Math.abs(v) < 0.05 ? 0 : v).toLocaleString(getLocale(), { maximumFractionDigits: 1 });
