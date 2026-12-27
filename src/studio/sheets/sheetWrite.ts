import { useGetMeQuery } from "../../api/repository/AuthApi";
import { useAuth, type AccountUser } from "../../auth/authStore";

// Студия, режим «Лист»: подтверждение и исправление значений — на платных тарифах (решение 26.12.2026).
// FREE и гость видят лист, рамки и карточку. Решает только план из GET /users/me (нет плана — FREE):
// studio.lightweight_only и studio.enforce здесь не учитываются — при выключенном STUDIO_FREE_ENFORCE сервер
// отдаёт FREE lightweight_only=false, а «Лист» на FREE всё равно только для просмотра (решение 27.12.2026).
// 3D и скачивание по-прежнему решает ../access.ts. «Технический паспорт» это не касается.
export type SheetWrite = "loading" | "free" | "paid";

export function sheetPlan(user: AccountUser): Exclude<SheetWrite, "loading"> {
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
