// T208: часы сервера по заголовку Date ответов API — возраст записей (created_at) считаем по ним, а не по часам браузера.
// Если Date недоступен (чужой origin без Access-Control-Expose-Headers), смещение 0 — берём часы браузера.
let offsetMs = 0;

/** Запоминает смещение «сервер − браузер» по заголовку Date ответа */
export function noteServerDate(date: string | null | undefined): void {
  if (!date) return;
  const server = Date.parse(date);
  if (Number.isFinite(server)) offsetMs = server - Date.now();
}

/** Текущее время сервера, мс */
export function serverNow(): number {
  return Date.now() + offsetMs;
}

/** Сколько миллисекунд прошло по часам сервера с момента iso (NaN — дата не разобрана) */
export function serverAgeMs(iso: string | null | undefined): number {
  const at = iso ? Date.parse(iso) : NaN;
  return serverNow() - at;
}
