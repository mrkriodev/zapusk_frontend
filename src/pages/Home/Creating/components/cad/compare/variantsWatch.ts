import { serverAgeMs, serverNow } from "../../../../../../api/serverClock";
import type { CadCompare, CadState } from "../../../../../../types/apiTypes/CadTypes";

/** T208: свежую карточку CAD опрашиваем не дольше 6 мин от created_at (PicoGK строится в фоне до 300 с) */
export const VARIANTS_WATCH_MS = 6 * 60_000;

/** Что-то из вариантов ещё не достроилось */
export const variantsPending = (compare: CadCompare | null | undefined) =>
  Boolean(compare?.items.some((v) => v.status === "building" || v.status === "pending"));

/**
 * До какого момента (по часам сервера, мс) ждать вариантов у карточки: только у последней версии диалога,
 * созданной меньше 6 мин назад, и только пока по данным карточки сравнения нет или PicoGK не готов. Иначе null.
 */
export function variantsWatchUntil(cad: CadState, latest: boolean): number | null {
  if (!latest || cad.source === "upload") return null;
  if (cad.compare?.enabled === true && !variantsPending(cad.compare)) return null;
  const age = serverAgeMs(cad.created_at);
  if (!Number.isFinite(age) || age >= VARIANTS_WATCH_MS) return null;
  return serverNow() + (VARIANTS_WATCH_MS - Math.max(age, 0));
}
