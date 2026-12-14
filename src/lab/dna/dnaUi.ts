import type { CadState } from "../../types/apiTypes/CadTypes";
import { t, getLang } from "../../i18n/i18n";

/** Сервер с C1–C3 (zapusk #224) всегда присылает поле dna_checksum (null — ДНК ещё не построена) */
export const hasLabDna = (cad: Pick<CadState, "dna_checksum">) => "dna_checksum" in cad;

/** Короткая контрольная сумма ДНК: первые 8 hex из 64 (полная — в подсказке и паспорте) */
export const shortChecksum = (sha: string | null | undefined) => (sha ? sha.slice(0, 8) : null);

/** Сохранить вложение (ДНК или паспорт JSON) */
export function saveJson(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

type ApiError = { status?: number | string; data?: { detail?: { code?: string } | string } };

/** Ответы POST …/restore понятным текстом (409 already_latest, generation_running; 404 — не автор или нет версии) */
export function restoreErrorText(error: unknown): string {
  const e = (error ?? {}) as ApiError;
  const code = typeof e.data?.detail === "object" ? e.data.detail?.code : undefined;
  if (code === "already_latest") return t("Эта версия уже последняя — возвращать нечего.");
  if (code === "generation_running") return t("Сейчас идёт генерация модели. Вернуть версию можно, когда она закончится.");
  if (e.status === 404) return t("Версия не найдена или вернуть её может только автор модели.");
  if (e.status === "FETCH_ERROR") return t("Нет связи с сервером. Проверьте соединение и попробуйте ещё раз.");
  return t("Не удалось вернуть версию. Попробуйте ещё раз.");
}

/** Версия с той же ДНК раньше этой (не та, из которой её восстановили): «тот же вход, что vK» */
export function sameInputAs(cad: CadState, all: CadState[]): number | null {
  if (!cad.dna_checksum) return null;
  const twin = all.find((other) => other.version < cad.version && other.dna_checksum === cad.dna_checksum && other.version !== cad.restored_from);
  return twin?.version ?? null;
}

/** Подписи критериев приёмки класса ЖРД (lab/classes/lre.py) — на случай, когда сервер не прислал title */
const CRITERION_LABELS: Record<string, string> = {
  twg_limit: "Предел температуры стенки со стороны газа",
  twg_target: "Цель расчёта температуры стенки со стороны газа",
  dp_over_pc: "Потери давления в тракте охлаждения",
  p_out_factor: "Давление на выходе тракта охлаждения",
  rp1_twc_ok: "Коксование керосина: температура стенки без риска",
  rp1_twc_max: "Коксование керосина: предельная температура стенки",
  pcrit_margin: "Давление охладителя относительно критического",
  safety_factor: "Коэффициент запаса прочности",
  crosscheck_threshold: "Допустимое расхождение расчётов уровней 1 и 2",
};

/** Человеческая подпись критерия: title сервера (по-русски) на русском сайте, иначе — словарь фронта; код — только если ничего нет */
export function criterionLabel(id: string, title?: string | null): string {
  const known = CRITERION_LABELS[id];
  if (title && (getLang() === "ru" || !known)) return title;
  return known ? t(known) : id;
}

/** Пояснение к порогу «инженерного запаса»: note («инженерный запас без первичного источника») повторяет заголовок
 *  плашки — не выводим; basis сервера (правило вида «предел − 50 K») — по-русски, поэтому только на русском сайте. */
export function marginBasis(c: { basis?: string | null; title?: string | null }): string | null {
  if (getLang() !== "ru" || !c.basis) return null;
  return c.title?.includes(c.basis) ? null : c.basis;
}
