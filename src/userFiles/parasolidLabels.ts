import { getLocale, t } from "../i18n/i18n";
import type { DocError, DocModel3d, Model3dSource } from "../types/apiTypes/UserFilesTypes";

const ENCODING: Record<NonNullable<Model3dSource["encoding"]>, string> = {
  text: "текстовый",
  neutral_binary: "двоичный",
  bare_binary: "двоичный без описания",
};

/** Дата без времени: считаем по UTC, иначе в западных поясах она съезжает на день назад */
const dateText = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(getLocale(), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Сведения из заголовка Parasolid; чего в файле нет — той строки нет */
export function parasolidRows(source: Model3dSource): [string, string][] {
  const rows: [string, string][] = [[t("Формат"), source.encoding ? `Parasolid XT, ${t(ENCODING[source.encoding])}` : "Parasolid XT"]];
  if (source.application) rows.push([t("Программа"), source.application]);
  if (source.kernel_version) rows.push([t("Версия Parasolid"), source.kernel_version]);
  if (source.schema_name) rows.push([t("Схема Parasolid"), source.schema_name]);
  if (source.date) rows.push([t("Дата в файле"), dateText(source.date)]);
  else if (source.date_raw) rows.push([t("Дата в файле"), source.date_raw]);
  if (source.units === "m") rows.push([t("Единицы"), t("метры")]);
  return rows;
}

const HINTS: Record<string, string> = { send_step_for_3d: "Для размеров и 3D пришлите STEP" };

/** Подсказки сервера по коду; незнакомый код не показываем */
export const modelHints = (model: DocModel3d) => (model.hints ?? []).filter((code) => HINTS[code]).map((code) => ({ code, text: t(HINTS[code]) }));

const REMARKS: Record<string, string> = {
  geometry_not_read: "Прочитан только заголовок файла, модель не читается",
  version_not_read: "Версию Parasolid прочитать не удалось",
};

/** Замечания к файлу Parasolid: про STEP говорит подсказка, поэтому здесь его нет */
export const parasolidRemark = (model: DocModel3d | null | undefined, err: DocError) =>
  (model?.source?.format === "parasolid" && REMARKS[err.code] ? t(REMARKS[err.code]) : null);
