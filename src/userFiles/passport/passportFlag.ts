// D2 (T95): технический паспорт детали поверх чертежа — за флагом сборки VITE_PART_PASSPORT_ENABLED=1 (по умолчанию выключен).
import { getLang, t } from "../../i18n/i18n";
import { isIges, isScanImage } from "../formats";
import { dimText } from "../dimText";
import { passportNumber, passportUnit } from "./passportUnits";
import type { PassportGroup, PassportItem, UserFile } from "../../types/apiTypes/UserFilesTypes";

export const PART_PASSPORT_ENABLED = import.meta.env.VITE_PART_PASSPORT_ENABLED === "1";

/** Чертежи, у которых сервер собирает паспорт: DXF, DWG, PDF, КОМПАС — CDW, SPW и фрагменты FRW (у КОМПАС листа нет, только список) */
const DRAWING_EXTS = new Set([".dxf", ".dwg", ".pdf", ".cdw", ".spw", ".frw"]);

export function hasPassport(file: UserFile): boolean {
  const ext = file.ext.startsWith(".") ? file.ext.toLowerCase() : `.${file.ext.toLowerCase()}`;
  // PDF — только чертёж (записки и отчёты в PDF паспорта не имеют)
  // Скан или фото — только распознанный чертёж: у него есть листы страниц
  if (isScanImage(ext)) return file.kind === "drawing" && !file.stored_only;
  // IGES и NX — только чертёж, у 3D-модели листа нет
  if (isIges(ext) || ext === ".prt") return file.kind === "drawing";
  return DRAWING_EXTS.has(ext) && (ext !== ".pdf" || file.kind === "drawing");
}

export const GROUP_ORDER: PassportGroup[] = ["identification", "material", "mass", "geometry", "dimensions", "roughness", "params"];

export const GROUP_LABEL: Record<PassportGroup, string> = {
  identification: "Обозначение и наименование",
  material: "Материал",
  mass: "Масса",
  geometry: "Габариты",
  dimensions: "Размеры",
  roughness: "Шероховатость",
  params: "Прочие параметры",
};

/** Порог «Подтвердить уверенные»: значения с confidence ≥ 0,9 */
export const SURE = 0.9;

/** Значение для показа: размер — как на чертеже, с единицей на языке сайта («⌀8 H10 (+0,058)», «37°38′») из полей пункта тем же dimText, что и
 *  «Как я понял» (value — с учётом исправления); нечисловое исправление — server shown; иначе value + единица */
export function shownValue(item: PassportItem): string {
  const lang = getLang();
  if (item.value_id.startsWith("dimensions/") && typeof item.value === "number") return dimText({ ...item, value: item.value }, lang);
  return item.shown ? passportNumber(item.shown, lang) : valueText(item.value, item.unit);
}

/** «было: …» до исправления: размер — тем же видом, что на чертеже */
export function extractedText(item: PassportItem): string {
  const { value, unit } = item.extracted;
  if (item.value_id.startsWith("dimensions/") && typeof value === "number") return dimText({ ...item, value, unit }, getLang());
  return valueText(value, unit);
}

/** Число — с десятичным знаком языка сайта, да/нет — словами, единица — на языке сайта («kg» → «кг» / «kg» / «千克») */
export function valueText(v: PassportItem["value"], unit: string | null): string {
  const lang = getLang();
  const text = typeof v === "number" ? passportNumber(String(v), lang) : v === true ? t("да") : v === false ? t("нет") : (v ?? "—");
  const u = passportUnit(unit, lang);
  return u ? `${text}\u00a0${u}` : String(text);
}
