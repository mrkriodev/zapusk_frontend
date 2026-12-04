import { t } from "../i18n/i18n";
import type { DocRef } from "../types/apiTypes/UserFilesTypes";

/** Место в файле коротко: «с. 4», «лист Расчёт, B3», «абз. 13», «табл. 2, r2c3», «грань 7». paragraph и table в ref — с 0. */
export function refText(ref: DocRef | null | undefined): string {
  if (!ref) return "";
  const cell = ref.cell ?? ref.range ?? null;
  if (ref.sheet) return cell ? t("лист {sheet}, {cell}", { sheet: ref.sheet, cell }) : t("лист {sheet}", { sheet: ref.sheet });
  if (ref.page != null) return t("с. {page}", { page: ref.page });
  if (ref.table != null) return cell ? t("табл. {n}, {cell}", { n: ref.table + 1, cell }) : t("табл. {n}", { n: ref.table + 1 });
  if (ref.paragraph != null) return t("абз. {n}", { n: ref.paragraph + 1 });
  if (cell) return t("ячейка {cell}", { cell });
  if (ref.face === "all") return t("вся модель");
  if (ref.face != null) return t("грань {n}", { n: ref.face });
  if (ref.block) return ref.block;
  return "";
}
