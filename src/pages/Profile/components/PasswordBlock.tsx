import { useState, type FormEvent } from "react";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { baseApi } from "../../../api/baseApi";
import { authStore, useAuth } from "../../../auth/authStore";
import { t } from "../../../i18n/i18n";

// T180. Смена пароля в профиле: POST /users/me/password {old_password?, new_password} → 204 (zapusk, infra_backend_dev).
// has_password=false — «Установить пароль» без текущего. Ошибки: 400 invalid_password | weak_password {reason},
// 422 weak_password {reason: length}, 429 too_many_attempts {retry_after_s}. Остальные сеансы сервер завершает, текущий остаётся.
const passwordApi = baseApi.injectEndpoints({
  endpoints: (b) => ({
    changePassword: b.mutation<void, { old_password?: string | null; new_password: string }>({
      query: (body) => ({ url: "/users/me/password", method: "POST", body }),
      invalidatesTags: ["Me"],
    }),
  }),
});

const PASSWORD_MIN = 8;
const field = "ym-disable-keys h-11 w-full rounded-xl bg-card px-3 text-[15px] text-ink ring-1 ring-line-strong outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent";
const label = "mb-1.5 block text-sm font-medium text-ink-2";

type Detail = { code?: string; reason?: string; retry_after_s?: number };

function errorText(error: unknown): { text: string; field?: "old" | "new" } {
  const e = error as FetchBaseQueryError | undefined;
  const d = (e?.data as { detail?: Detail } | undefined)?.detail;
  if (d?.code === "invalid_password") return { text: t("Текущий пароль неверен."), field: "old" };
  if (d?.code === "weak_password" && d.reason === "common") return { text: t("Этот пароль есть в списках утёкших паролей. Придумайте другой."), field: "new" };
  if (d?.code === "weak_password" && d.reason === "trivial") return { text: t("Пароль слишком простой: не используйте один символ или последовательность вроде 12345678 или qwertyui."), field: "new" };
  // length — 422 (как при регистрации), trivial и common — 400
  if (d?.code === "weak_password" || e?.status === 422) return { text: t("Пароль — не короче 8 символов."), field: "new" };
  if (e?.status === 429) {
    const min = Math.max(1, Math.ceil((d?.retry_after_s ?? 900) / 60));
    return { text: t("Слишком много попыток. Попробуйте через {n} мин.", { n: min }) };
  }
  if (e?.status === "FETCH_ERROR" || e?.status === "TIMEOUT_ERROR") return { text: t("Нет связи с сервером. Попробуйте ещё раз.") };
  return { text: t("Не удалось сменить пароль. Попробуйте ещё раз.") };
}

export default function PasswordBlock() {
  const { user } = useAuth();
  // Старый сервер без has_password — считаем, что пароль есть (вход у всех по паролю)
  const hasPassword = user?.has_password !== false;
  const [change, { isLoading }] = passwordApi.useChangePasswordMutation();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<{ text: string; field?: "old" | "new" | "repeat" } | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const reset = () => {
    setCurrent("");
    setNext("");
    setRepeat("");
    setError(null);
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (isLoading) return;
    if (hasPassword && !current) return setError({ text: t("Введите текущий пароль."), field: "old" });
    if (next.length < PASSWORD_MIN) return setError({ text: t("Пароль — не короче 8 символов."), field: "new" });
    if (hasPassword && next === current) return setError({ text: t("Новый пароль совпадает с текущим."), field: "new" });
    if (next !== repeat) return setError({ text: t("Пароли не совпадают."), field: "repeat" });
    setError(null);
    try {
      await change(hasPassword ? { old_password: current, new_password: next } : { new_password: next }).unwrap();
      if (user) authStore.setUser({ ...user, has_password: true });
      reset();
      setOpen(false);
      setDone(hasPassword ? t("Пароль изменён. Остальные сеансы завершены.") : t("Пароль установлен. Остальные сеансы завершены."));
    } catch (err) {
      setError(errorText(err));
    }
  };

  const title = hasPassword ? t("Сменить пароль") : t("Установить пароль");
  const invalid = (f: "old" | "new" | "repeat") => (error?.field === f ? { "aria-invalid": true, "aria-describedby": "password-error" } : {});

  return (
    <section aria-labelledby="password-title" data-testid="password-block" className="mt-4 rounded-3xl bg-panel p-5 ring-1 ring-line/70 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-panel-2 text-ink-2"><KeyRound className="h-4 w-4" strokeWidth={1.8} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="password-title" className="text-base font-medium text-ink">{t("Пароль")}</h2>
          <p className="text-xs text-muted">{hasPassword ? t("Пароль для входа по почте.") : t("У аккаунта ещё нет пароля для входа по почте.")}</p>
        </div>
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setDone(null); }} className="rounded-full px-3 py-1.5 text-xs font-medium text-ink-2 ring-1 ring-line-strong transition-colors hover:bg-panel-3">
            {title}
          </button>
        )}
      </div>

      {done && !open && <p role="status" className="mt-3 text-sm text-success">{done}</p>}

      {open && (
        <form noValidate onSubmit={submit} className="mt-4 grid max-w-xl gap-4">
          {hasPassword && (
            <div>
              <label htmlFor="password-current" className={label}>{t("Текущий пароль")}</label>
              <input id="password-current" type={show ? "text" : "password"} value={current} maxLength={256} autoComplete="current-password"
                onChange={(e) => { setCurrent(e.target.value); setError(null); }} className={field} autoFocus {...invalid("old")} />
            </div>
          )}
          <div>
            <label htmlFor="password-new" className={label}>{t("Новый пароль")}</label>
            <div className="relative">
              <input id="password-new" type={show ? "text" : "password"} value={next} maxLength={256} autoComplete="new-password" placeholder={t("Не короче 8 символов")}
                onChange={(e) => { setNext(e.target.value); setError(null); }} className={`${field} pr-11`} autoFocus={!hasPassword} aria-describedby="password-hint" {...invalid("new")} />
              <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? t("Скрыть пароль") : t("Показать пароль")} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted hover:text-ink">
                {show ? <EyeOff className="h-4 w-4" strokeWidth={1.8} /> : <Eye className="h-4 w-4" strokeWidth={1.8} />}
              </button>
            </div>
            <p id="password-hint" className="mt-1.5 text-xs leading-relaxed text-muted">
              {t("Не короче 8 символов. Простые и утёкшие пароли, например 12345678 или qwerty123, не подойдут.")}
            </p>
          </div>
          <div>
            <label htmlFor="password-repeat" className={label}>{t("Повторите новый пароль")}</label>
            <input id="password-repeat" type={show ? "text" : "password"} value={repeat} maxLength={256} autoComplete="new-password"
              onChange={(e) => { setRepeat(e.target.value); setError(null); }} className={field} {...invalid("repeat")} />
          </div>
          <p className="rounded-xl bg-card px-3 py-2.5 text-xs leading-relaxed text-muted ring-1 ring-line/70">
            {t("После смены пароля остальные сеансы будут завершены: на других устройствах нужно будет войти заново. На этом устройстве вы останетесь в аккаунте.")}
          </p>
          {error && <p id="password-error" role="alert" className="text-sm text-danger">{error.text}</p>}
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <button type="button" onClick={() => { reset(); setOpen(false); }} className="rounded-full bg-panel-2 px-4 py-2.5 text-sm font-medium text-ink transition-colors hover:bg-panel-3">{t("Отмена")}</button>
            <button type="submit" disabled={isLoading} className="rounded-full bg-accent-strong px-4 py-2.5 text-sm font-medium text-white transition-colors enabled:hover:bg-accent-strong-hover disabled:opacity-60">
              {isLoading ? t("Сохранение…") : title}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
