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

/** Пока /users/me не ответил — "loading": кнопок записи нет, строки о тарифе тоже нет (без мигания) */
export function useSheetWrite(): SheetWrite {
  const { token, user } = useAuth();
  const me = useGetMeQuery(undefined, { skip: !token });
  if (!token) return "free";
  const current = me.data ?? (me.isError ? user : null);
  return current ? sheetPlan(current) : "loading";
}
