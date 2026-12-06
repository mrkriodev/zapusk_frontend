// T132 (решения 18 и 41). Экран-ограничение пробного режима и тарифа FREE. Сервер отвечает 403 с detail.code:
// guest_limit (кончились пробные диалоги), auth_required (генерация только после регистрации),
// plan_required (функция платного тарифа; feature: generation | revise | publish | download).
// Решение 04.12: 402/429 token_limit_reached и generation_limit_reached — лимит тарифа исчерпан (message, ссылка на тариф).
// T180: auth_required приходит как 401 (гость без Bearer) — baseApi сразу открывает окно «Зарегистрируйтесь или войдите»;
// 403 auth_required от старого сервера по-прежнему рисуется здесь. Экран рисует ленивый AccessUI.
export type Gate = {
  code: "guest_limit" | "auth_required" | "plan_required" | "token_limit_reached" | "generation_limit_reached";
  feature?: string;
  limit?: number | null;
  message?: string;
};

/** Ограничение из ответа сервера ({ data: { detail } }); иначе null */
export function gateFromError(error: unknown): Gate | null {
  const d = (error as { data?: { detail?: Gate } } | null)?.data?.detail;
  return d && /^(guest_limit|(auth|plan)_required|\w+_limit_reached)$/.test(d.code) ? d : null;
}
