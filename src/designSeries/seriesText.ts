import type { DesignSeries, SeriesCandidate } from "./designSeriesApi";

// Подписи экрана «Серия вариантов» — тексты сайта по кодам сервера (без серверных сообщений).
// Возвращают русскую строку-ключ для t() (переводы — dict/designSeries.ts).

const FAMILY: Record<string, string> = {
  smooth: "Плавная", faceted: "Гранёная", organic: "Органическая", cascade: "Каскадная", asymmetric: "Асимметричная",
};

/** Название варианта: семейство формы — подписью сайта; у двигателя — подпись сервера (название из банка) */
export function candidateName(c: SeriesCandidate): { key: string } | { raw: string } {
  if (c.family && FAMILY[c.family]) return { key: FAMILY[c.family] };
  if (c.label?.trim()) return { raw: c.label.trim() };
  return { key: "Вариант" };
}

// причина в attempts[-1].reason точнее, чем error
const REASON: Record<string, string> = {
  volume_budget: "Превышен допустимый объём материала",
  collision: "Детали пересекаются",
  step_roundtrip: "Файл STEP не прочитался обратно без потерь",
  replay: "Модель не повторилась при пересборке",
  protected_region: "Задета защищённая область детали",
  envelope: "Выходит за допустимые габариты",
};
const ERROR: Record<string, string> = {
  geometry_rejected: "Геометрия не прошла обязательные проверки",
  build_failed: "Модель не удалось построить",
  mesh_check_incomplete: "Проверку сетки не удалось завершить",
  duplicate_geometry: "Совпадает с другим вариантом серии",
  timeout: "Построение не уложилось во время",
};

/** Почему вариант отклонён — понятной фразой; неизвестный код — общая */
export function rejectReason(c: SeriesCandidate): string {
  const last = c.attempts?.length ? c.attempts[c.attempts.length - 1] : undefined;
  return (last?.reason && REASON[last.reason]) || (last?.error && ERROR[last.error]) || "Не прошёл обязательные проверки";
}

const FALLBACK: Record<string, string> = {
  model_busy: "Модель была занята",
  llm_unavailable: "Модель была недоступна",
  invalid_reply: "Ответ модели не прошёл проверку",
};

/** «Собран по шаблону: модель не ответила» — только если шаблон подставлен вместо ответа модели.
 *  fallback=base_components в старых записях — базовые детали двигателя, не ответ модели. */
export function templateNote(c: SeriesCandidate): { note: string; reason: string | null } | null {
  if (c.strategy !== "template" || !c.fallback || c.fallback === "base_components") return null;
  return { note: "Собран по шаблону: модель не ответила", reason: (c.fallback_reason && FALLBACK[c.fallback_reason]) || null };
}

/** Подставлены базовые детали двигателя (новый ключ components_fallback или старый fallback) */
export const baseComponents = (c: SeriesCandidate) =>
  c.components_fallback === "base_components" || c.fallback === "base_components" || Boolean(c.stock_replacements?.length);

export function seriesStatus(s: DesignSeries): string {
  if (s.status === "queued" || s.status === "running") return "Серия строится…";
  if (s.status === "failed") return "Серия прервана. Базовая версия сохранена.";
  const ready = s.candidates.filter((c) => c.status === "ready").length;
  if (!ready) return "Нет вариантов, прошедших обязательные проверки. Базовая версия сохранена.";
  return "Готово вариантов: {ready} из {total}";
}

/** Номер выбранного варианта, если выбор уже сделан */
export function selectedNumber(s: DesignSeries): number | null {
  const id = s.selection?.candidate_id;
  return id ? s.candidates.find((c) => c.id === id)?.number ?? null : null;
}

/** Первый готовый вариант — для подсказки «Сохрани вариант N» */
export function firstReady(s: DesignSeries): number | null {
  return s.candidates.find((c) => c.status === "ready")?.number ?? null;
}
