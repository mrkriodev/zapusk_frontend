// Размер чертежа строкой — общий для «Как я понял» (docItems) и технического паспорта (passportFlag).
// Только показ: подтверждаемые значения (value_id) и отправка на сервер не меняются.
// Без импортов i18n — проверяется в node (e2e/dim_text_check.mts).
import { passportUnit } from "./passport/passportUnits";

type Lang = "ru" | "en" | "zh";

/** Поля размера zapusk.doc/1 (Dimension) и пункта паспорта (PassportItem) */
export type DimFields = {
  value: number;
  unit?: string | null;
  prefix?: string | null;
  fit?: string | null;
  tol_plus?: number | null;
  tol_minus?: number | null;
};

const SIGNS = new Set(["⌀", "R", "M", "S⌀", "SR"]);
const MINUS = "\u2212";

/** Число с десятичным знаком языка: 0,058 (ru) / 0.058 (en, zh); до 6 знаков после запятой, без хвостовых нулей.
 *  Разряды целой части — только у размеров (group) и от пяти цифр: «1500» как на чертеже, «12 500» (ru, неразрывный
 *  пробел) / «12,500» (en, zh). Числа общих таблиц файла (артикулы, коды) — без разрядов: dimNumber(v, lang, false) */
export function dimNumber(v: number, lang: Lang, group = true): string {
  const [int, frac] = String(Number(Math.abs(v).toFixed(6))).split(".");
  const grouped = group && int.length > 4 ? int.replace(/\B(?=(\d{3})+$)/g, lang === "ru" ? "\u00a0" : ",") : int;
  return (v < 0 ? MINUS : "") + grouped + (frac ? (lang === "ru" ? "," : ".") + frac : "");
}

/** Угол в градусах → 37°38′ (секунды — только если они есть: 12°30′15″) */
export function angleText(v: number): string {
  const total = Math.round(Math.abs(v) * 3600);
  const d = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${v < 0 && total ? MINUS : ""}${d}°${m || s ? `${m}′` : ""}${s ? `${s}″` : ""}`;
}

const isAngle = (unit?: string | null) => unit === "deg" || unit === "°";
const num = (v: number, unit: string | null | undefined, lang: Lang) => (isAngle(unit) ? angleText(v) : dimNumber(v, lang));
const signed = (v: number, unit: string | null | undefined, lang: Lang) => (v > 0 ? "+" : "") + num(v, unit, lang);

/** Отклонения: «±0,15», «+0,058» (нулевое не пишем), «−0,025 −0,05», «+0,2 +0,1»; без отклонений — "" */
export function tolText(d: Pick<DimFields, "tol_plus" | "tol_minus" | "unit">, lang: Lang): string {
  const up = d.tol_plus ?? null;
  const lo = d.tol_minus ?? null;
  if (up != null && lo != null && up === -lo && up !== 0) return `±${num(Math.abs(up), d.unit, lang)}`;
  return [up, lo].filter((x): x is number => x != null && x !== 0).map((x) => signed(x, d.unit, lang)).join(" ");
}

/** «⌀8 H10 (+0,058) мм», «25 ±0,15 мм», «M12», «37°38′». withUnit=false — без единицы. */
export function dimText(d: DimFields, lang: Lang, withUnit = true): string {
  const sign = d.prefix && SIGNS.has(d.prefix) ? d.prefix : "";
  const tol = tolText(d, lang);
  const sym = tol.startsWith("±");
  const parts = [`${sign}${num(d.value, d.unit, lang)}`];
  if (d.fit) parts.push(d.fit);
  // со знаком посадки и при несимметричных отклонениях — в скобках, как на чертеже: ⌀8H10(+0,058)
  if (tol) parts.push(d.fit || !sym ? `(${tol})` : tol);
  // единица — в конце: к ней относятся и номинал, и отклонения; у резьбы и углов не пишем
  const unit = withUnit && sign !== "M" && !isAngle(d.unit) ? passportUnit(d.unit, lang) : "";
  return parts.join(" ") + (unit ? `\u00a0${unit}` : "");
}

/** Подпись строки по знаку размера — ключ словаря (переводит вызывающий) */
export function dimLabel(d: Pick<DimFields, "prefix" | "unit">): string {
  if (d.prefix === "⌀" || d.prefix === "S⌀") return "Диаметр";
  if (d.prefix === "R" || d.prefix === "SR") return "Радиус";
  if (d.prefix === "M") return "Резьба";
  return isAngle(d.unit) ? "Угол" : "Размер";
}
