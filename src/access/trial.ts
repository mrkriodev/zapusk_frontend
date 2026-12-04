import { baseApi } from "../api/baseApi";
import { useAuth } from "../auth/authStore";
import { DEVICE_TOKEN_KEY } from "../api/authHeaders";

// T132. Пробный режим гостя и лимиты FREE: GET /trial (гость — по X-User-Id и X-Device-Token, аккаунт — по Bearer).
// Ограничения включает сервер (enforce.guest = GUEST_ENFORCE, enforce.free = STUDIO_FREE_ENFORCE, enforce.limits = PLAN_LIMITS_ENFORCE);
// по умолчанию все выключены — лимиты null, всё разрешено.
export type PlanFeature = "revise" | "publish" | "factory" | "download";
export type TrialState = {
  guest: boolean;
  plan?: string | null;
  dialogs_used: number | null;
  dialogs_limit: number | null;
  can_create_dialog?: boolean;
  can_generate?: boolean;
  generations_used?: number | null;
  generations_limit?: number | null;
  features?: Partial<Record<PlanFeature, boolean>> | null;
  enforce?: { guest?: boolean; free?: boolean; limits?: boolean } | null;
  period_start?: string | null;
  period_end?: string | null;
  device_token?: string | null;
};

export const trialApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    getTrial: b.query<TrialState, void>({
      query: () => "/trial",
      transformResponse: (d: TrialState) => (d.device_token && localStorage.setItem(DEVICE_TOKEN_KEY, d.device_token), d),
      // Счётчик меняется вместе со списком диалогов и после генерации — оба случая сбрасывают тег Conversations
      providesTags: ["Conversations"],
    }),
  }),
});

export type Access = {
  /** Гость в пробном режиме (лимит включён на сервере) — данные счётчика */
  guest?: TrialState;
  /** Аккаунт (не гость): тариф, лимиты и функции из GET /trial */
  free?: TrialState;
  /** Запуск генерации закрыт: гостю — регистрация, аккаунту сверх лимита генераций (can_generate=false) — тариф */
  lock?: "guest" | "plan";
  /** Функция платного тарифа закрыта на FREE */
  blocked: (feature: PlanFeature) => boolean;
};

export function useAccess(): Access {
  const signedIn = Boolean(useAuth().token);
  const d = trialApi.useGetTrialQuery().data;
  const guest = !signedIn && d?.guest && d.dialogs_limit != null ? d : undefined;
  // Аккаунт: генерации ограничивает enforce.limits (PLAN_LIMITS_ENFORCE), платные функции — enforce.free (STUDIO_FREE_ENFORCE)
  const free = signedIn && d && !d.guest ? d : undefined;
  return {
    guest,
    free,
    lock: d?.can_generate !== false ? undefined : guest ? "guest" : free ? "plan" : undefined,
    blocked: (f) => Boolean(free?.enforce?.free) && free?.features?.[f] === false,
  };
}
