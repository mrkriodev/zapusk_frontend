import { JOB_POLL_TIMEOUT_MS } from "../../../../constants/constants";

/** T224: время начала слежения за CAD-задачей хранится в sessionStorage по job_id —
 * перезагрузка вкладки не запускает 12-минутный частый опрос заново */
const PREFIX = "zapusk.jobStartedAt:";

function read(key: string): number | null {
  try {
    const value = Number(sessionStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** Убираем записи старше двух сроков опроса — задачи давно закончились */
function prune(now: number) {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      const at = read(key);
      if (at == null || now - at > 2 * JOB_POLL_TIMEOUT_MS) sessionStorage.removeItem(key);
    }
  } catch {
    // sessionStorage недоступен — считаем от текущего момента
  }
}

export function saveJobStartedAt(jobId: string, at: number) {
  try {
    sessionStorage.setItem(PREFIX + jobId, String(Math.round(at)));
  } catch {
    // без хранилища — только в памяти вкладки
  }
}

/** Когда начали следить за задачей (часы браузера, мс); первая встреча — сейчас, и запоминаем.
 * Время из будущего (переставили часы) не берём */
export function jobStartedAt(jobId: string): number {
  const now = Date.now();
  prune(now);
  const saved = read(PREFIX + jobId);
  if (saved != null && saved <= now) return saved;
  saveJobStartedAt(jobId, now);
  return now;
}
