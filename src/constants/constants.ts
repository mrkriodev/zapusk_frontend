// T218: генерация ЖРД в сборе (engine_assembly) идёт до 10 мин — первые 12 мин статус задачи читаем раз в 2 с,
// потом реже, раз в 20 с, до 30 мин от начала; после — пауза и кнопка «Повторить чтение CAD-задачи» (результат не теряется)
export const JOB_POLL_MS = 2000;
export const JOB_POLL_FAST_MS = 12 * 60_000;
export const JOB_POLL_SLOW_MS = 20_000;
export const JOB_POLL_TIMEOUT_MS = 30 * 60_000;
