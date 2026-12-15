/** Идентификатор пользователя без префикса «u:»: /conversations отдаёт user_id «u:<uuid>», а /users/me — id без него
 *  (smoke после #274). Сравнивать id диалога и пользователя только через sameUserId. */
export const normalizeUserId = (id: string | null | undefined): string => (id ?? "").trim().replace(/^u:/i, "");

export function sameUserId(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = normalizeUserId(a);
  return left !== "" && left === normalizeUserId(b);
}
