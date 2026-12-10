import { getLocale } from "../../../i18n/i18n";

/** Числа калькуляторов справочника: ввод принимает и точку, и запятую; вывод — по языку интерфейса и для KaTeX. */

export const parseNum = (s: string) => {
  const v = Number(s.replace(/\s/g, "").replace(",", "."));
  return s.trim() === "" ? NaN : v;
};

/** Значение поля или null, если оно не число или вне диапазона */
export function numIn(s: string, min: number, max: number): number | null {
  const v = parseNum(s);
  return Number.isFinite(v) && v >= min && v <= max ? v : null;
}

/** Число для вывода: maxFrac знаков после запятой, разделители разрядов по языку интерфейса */
export function fmt(n: number, maxFrac = 2, minFrac = 0) {
  return n.toLocaleString(getLocale(), { maximumFractionDigits: maxFrac, minimumFractionDigits: minFrac });
}

/** Значащие цифры: 4 по умолчанию (8,794; 0,0253; 35 248) */
export function fmtSig(n: number, digits = 4) {
  if (!Number.isFinite(n)) return "—";
  if (n === 0) return "0";
  const abs = Math.abs(n);
  const frac = Math.max(0, digits - 1 - Math.floor(Math.log10(abs)));
  return fmt(n, Math.min(frac, 10));
}

/** Число для формулы KaTeX: запятая {,} (на en/zh — точка), большие и малые — через 10^k */
export function texNum(n: number, digits = 4): string {
  if (n === 0) return "0";
  const abs = Math.abs(n);
  const exp = Math.floor(Math.log10(abs));
  // десятичная запятая — по-русски, на en/zh точка (как у fmt)
  const comma = getLocale().startsWith("ru");
  const ru = (s: string) => (comma ? s.replace(".", "{,}") : s);
  if (exp >= 5 || exp <= -4) {
    const mant = Number((n / 10 ** exp).toPrecision(Math.min(digits, 4)));
    return `${mant === 1 ? "" : `${ru(String(mant))}\\cdot`}10^{${exp}}`;
  }
  const v = Number(n.toPrecision(digits));
  const [int, frac] = String(v).split(".");
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, "\\,");
  return frac ? `${grouped}${comma ? "{,}" : "."}${frac}` : grouped;
}
