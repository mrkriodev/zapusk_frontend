// С1: режим «Лист» в Студии — чертёж из «Моих файлов» с рамками значений. За флагом сборки VITE_STUDIO_SHEETS_ENABLED=1
// (по умолчанию выключен). Права на тарифах — как у Студии: FREE смотрит лист и рамки, подтверждение и исправление
// значений остаются, как в «Техническом паспорте».
import { hasPassport } from "../../userFiles/passport/passportFlag";
import type { PassportItem, UserFile } from "../../types/apiTypes/UserFilesTypes";

export const STUDIO_SHEETS_ENABLED = import.meta.env.VITE_STUDIO_SHEETS_ENABLED === "1";

export type StudioMode = "3d" | "sheet";

const MODEL_EXTS = new Set([".step", ".stp", ".stl", ".obj", ".3mf"]);
/** КОМПАС: листа нет — миниатюра из файла (.cdw, .frw) или таблица спецификации (.spw) */
export const KOMPAS_EXTS = new Set([".cdw", ".frw", ".spw"]);

export const fileExt = (file: Pick<UserFile, "ext">) => (file.ext.startsWith(".") ? file.ext : `.${file.ext}`).toLowerCase();

/** Доступные режимы: «3D» — у моделей (сетка просмотра), «Лист» — у чертежей; показываем только доступное */
export function studioModes(file: UserFile): StudioMode[] {
  const modes: StudioMode[] = [];
  if (MODEL_EXTS.has(fileExt(file)) || file.kind === "model3d") modes.push("3d");
  if (hasPassport(file)) modes.push("sheet");
  return modes;
}

/** Чертёж открывается на «Листе», модель — на «3D» */
export const defaultMode = (file: UserFile): StudioMode => (hasPassport(file) ? "sheet" : "3d");

/** Значение с рамкой на одном из листов */
export const framed = (item: PassportItem, sheets: number[]) => Boolean(item.source.bbox && item.source.sheet_n && sheets.includes(item.source.sheet_n));
