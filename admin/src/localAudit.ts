/**
 * Журнал причин на клиенте (A4) — для действий, где сервер пока не принимает причину:
 * отзыв служебного токена, удаление администратора, сброс 2FA (по api/openapi.yaml у них нет тела).
 * Причина всё равно уходит в теле запроса { reason } — сервер её сейчас игнорирует и начнёт
 * писать в журнал аудита, как только поле появится. Здесь она хранится в localStorage этого браузера.
 */
const KEY = "zapusk_admin_reason_log";
const MAX = 200;

export type LocalReason = { at: string; action: string; target: string; reason: string };

export function readLocalReasons(): LocalReason[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function logLocalReason(action: string, target: string, reason: string) {
  try {
    const next = [{ at: new Date().toISOString(), action, target, reason }, ...readLocalReasons()].slice(0, MAX);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* хранилище недоступно — действие уже выполнено, журнал необязателен */
  }
}

/** Подсказка в ReasonModal для таких действий */
export const LOCAL_REASON_HINT = "Сервер пока не сохраняет причину для этого действия: она отправляется в запросе и записывается в журнал этого браузера.";
