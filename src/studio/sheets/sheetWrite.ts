import { useGetMeQuery } from "../../api/repository/AuthApi";
import { useAuth, type AccountUser } from "../../auth/authStore";

// Студия, режим «Лист»: подтверждение и исправление значений — на платных тарифах (решение 26.12.2026).
// FREE и гость видят лист, рамки и карточку. Тариф — как в ../access.ts: решает studio.lightweight_only
// из GET /users/me (STUDIO_FREE_ENFORCE), иначе план (нет плана — FREE). «Технический паспорт» это не касается.
export type SheetWrite = "loading" | "free" | "paid";

export function sheetPlan(user: AccountUser): Exclude<SheetWrite, "loading"> {
  const s = user.studio;
  if (s && s.lightweight_only != null) return s.lightweight_only ? "free" : "paid";
  return (user.plan || "FREE").toUpperCase() === "FREE" ? "free" : "paid";
}

/** Сервер отказал в записи из «Листа» (403 plan_required, feature sheet_write, zapusk #451) */
export function sheetWriteRefused(e: unknown): boolean {
  const err = e as { status?: unknown; data?: { detail?: { code?: string; feature?: string } } };
  return err?.status === 403 && err.data?.detail?.code === "plan_required" && err.data.detail.feature === "sheet_write";
}

/** Пока /users/me не ответил — "loading": кнопок записи нет, строки о тарифе тоже нет (без мигания).
 *  refresh — перечитать /users/me (после отказа сервера тариф мог смениться). */
export function useSheetWrite(): { write: SheetWrite; refresh: () => void } {
  const { token, user } = useAuth();
  const me = useGetMeQuery(undefined, { skip: !token });
  const refresh = () => { if (token) void me.refetch(); };
  if (!token) return { write: "free", refresh };
  const current = me.data ?? (me.isError ? user : null);
  return { write: current ? sheetPlan(current) : "loading", refresh };
}
