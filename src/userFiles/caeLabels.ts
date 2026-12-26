import { t } from "../i18n/i18n";
import type { DocError } from "../types/apiTypes/UserFilesTypes";

/** Подпись сводки расчётного файла. Часть подписей сервер собирает на лету: «Элементы C3D10», «Поле T (узлы): min» */
export function caeLabel(raw: string): string {
  const type = /^Элементы (.+)$/.exec(raw);
  if (type) return t("Элементы {type}", { type: type[1] === "прочие типы" ? t("прочие типы") : type[1] });
  const field = /^Поле (.+) \((узлы|ячейки)(, \|v\|)?\): (min|max)$/.exec(raw);
  if (field) return t("Поле {name} ({where}): {stat}", { name: field[1], where: `${t(field[2])}${field[3] ?? ""}`, stat: field[4] });
  return t(raw);
}

const TRUNCATED = /^Таблица «(.+)»: в документе первые (\d+) строк из (\d+)$/;

/** Сколько строк в таблице файла всего: в ответе не больше 200, полное число — в примечании table_truncated */
export function caeTableTotal(errors: readonly DocError[], title: string | null | undefined): number | undefined {
  for (const err of errors) {
    const m = err.code === "table_truncated" ? TRUNCATED.exec(err.message ?? "") : null;
    if (m && m[1] === title) return Number(m[3]);
  }
  return undefined;
}

/** Замечания расчётного файла на языке сайта; незнакомый текст — null, остаётся как прислал сервер */
export function caeNote(code: string, message: string | null | undefined): string | null {
  const cut = code === "table_truncated" ? TRUNCATED.exec(message ?? "") : null;
  if (cut) return t("Таблица «{title}»: в карточку переданы первые {n} строк из {total}", { title: t(cut[1]), n: cut[2], total: cut[3] });
  const pieces = code === "pieces" ? /^Частей Piece: (\d+)/.exec(message ?? "") : null;
  if (pieces) return t("Частей Piece в файле: {n}. Узлы и ячейки сложены по всем частям", { n: pieces[1] });
  const same = /^И ещё (\d+) таких же/.exec(message ?? "");
  return same ? t("И ещё таких же: {n}", { n: same[1] }) : null;
}
