// D2 (T95): технический паспорт детали поверх чертежа — за флагом сборки VITE_PART_PASSPORT_ENABLED=1 (по умолчанию выключен).
import { t } from "../../i18n/i18n";
import type { PassportGroup, PassportItem, UserFile } from "../../types/apiTypes/UserFilesTypes";

export const PART_PASSPORT_ENABLED = import.meta.env.VITE_PART_PASSPORT_ENABLED === "1";

/** Чертежи, у которых сервер собирает паспорт: DXF, DWG, PDF, КОМПАС (у КОМПАС листа нет, только список) */
const DRAWING_EXTS = new Set([".dxf", ".dwg", ".pdf", ".cdw", ".spw"]);

export function hasPassport(file: UserFile): boolean {
  const ext = file.ext.startsWith(".") ? file.ext.toLowerCase() : `.${file.ext.toLowerCase()}`;
  // PDF — только чертёж (записки и отчёты в PDF паспорта не имеют)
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

/** Значение для показа: размер — как на чертеже («⌀50 H7»; сервер пересчитывает его и после исправления), иначе value + единица */
export function shownValue(item: PassportItem): string {
  return item.shown || valueText(item.value, item.unit);
}

/** Число — с десятичной запятой (как в ГОСТ), да/нет — словами */
export function valueText(v: PassportItem["value"], unit: string | null): string {
  const text = typeof v === "number" ? String(v).replace(".", ",") : v === true ? t("да") : v === false ? t("нет") : (v ?? "—");
  return unit ? `${text} ${unit}` : String(text);
}
