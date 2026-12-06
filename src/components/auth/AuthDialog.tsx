import { Fragment, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff, X } from "lucide-react";
import { reachGoal } from "../../analytics/metrika";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { AccessSlot } from "../../access/lazy";
import { t } from "../../i18n/i18n";
import { authStore, useAuth } from "../../auth/authStore";
import { returnPath } from "../../auth/guard";
import { useLocation, useNavigate } from "react-router-dom";
import { baseApi } from "../../api/baseApi";
import { useGetMeQuery, useLoginMutation, useRegisterMutation } from "../../api/repository/AuthApi";
import { store } from "../../store/store";
import { EMAIL_RE, useProfile } from "../../profile/profileStore";
import { LEGAL_CONSENT_REQUIRED, LEGAL_ACCEPTANCE, legalPath, type LegalDocSlug } from "../../constants/legal";

const PASSWORD_MIN = 8;
// ym-disable-keys: Вебвизор Метрики не записывает почту, имя и пароль (содержимое заменяется звёздочками)
const field = "ym-disable-keys h-11 w-full rounded-xl bg-card px-3 text-[15px] text-ink ring-1 ring-line-strong outline-none placeholder:text-subtle focus:ring-2 focus:ring-accent";
const label = "mb-1.5 block text-sm font-medium text-ink-2";

const docLink = "font-medium text-accent-text underline-offset-2 hover:underline";

/** Переведённая строка с подстановкой ссылок на документы: t("… {terms} …") + { terms: ["terms", "Пользовательского соглашения"] } */
function withDocLinks(template: string, links: Record<string, [LegalDocSlug, string]>): ReactNode[] {
  return t(template).split(/(\{\w+\})/).map((part, i) => {
    const link = /^\{(\w+)\}$/.exec(part)?.[1];
    const target = link ? links[link] : undefined;
    if (!target) return <Fragment key={i}>{part}</Fragment>;
    return (
      <a key={i} href={legalPath(target[0])} target="_blank" rel="noopener noreferrer" className={docLink}>
        {t(target[1])}
      </a>
    );
  });
}

const checkbox = "mt-0.5 h-4 w-4 shrink-0 cursor-pointer disabled:cursor-not-allowed rounded accent-[var(--color-accent)]";

const errorText = (error: unknown, mode: "login" | "register") => {
  const e = error as FetchBaseQueryError | undefined;
  const detail = (e?.data as { detail?: { code?: string; reason?: string } } | undefined)?.detail;
  const code = detail?.code;
  if (code === "email_taken") return t("Эта почта уже зарегистрирована. Войдите в аккаунт.");
  if (code === "invalid_email") return t("Введите почту в формате name@example.com.");
  if (code === "weak_password" && detail?.reason === "common") return t("Этот пароль есть в списках утёкших паролей. Придумайте другой.");
  if (code === "weak_password" && detail?.reason === "trivial") return t("Пароль слишком простой: не используйте один символ или последовательность вроде 12345678 или qwertyui.");
  if (code === "weak_password") return t("Пароль — не короче 8 символов.");
  if (e?.status === 401) return t("Неверная почта или пароль.");
  if (e?.status === 429) return t("Слишком много попыток. Попробуйте через 15 минут.");
  if (e?.status === 404 || e?.status === 405) return t("Вход пока не подключён на сервере.");
  if (e?.status === "FETCH_ERROR" || e?.status === "TIMEOUT_ERROR") return t("Нет связи с сервером. Попробуйте ещё раз.");
  return mode === "login" ? t("Не удалось войти. Попробуйте ещё раз.") : t("Не удалось зарегистрироваться. Попробуйте ещё раз.");
};

function AuthForm({ mode }: { mode: "login" | "register" }) {
  const [login, loginState] = useLoginMutation();
  const [register, registerState] = useRegisterMutation();
  const busy = loginState.isLoading || registerState.isLoading;
  const [name, setName] = useState("");
  // Почта, указанная раньше в профиле этого браузера, подставляется сама
  const savedEmail = useProfile().email;
  const [email, setEmail] = useState(savedEmail ?? "");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Оба согласия по умолчанию сняты: пользователь отмечает их сам
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPdn, setAcceptPdn] = useState(false);
  const legalMissing = LEGAL_CONSENT_REQUIRED && mode === "register" && (!acceptTerms || !acceptPdn);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const cleanEmail = email.trim();
    if (!EMAIL_RE.test(cleanEmail)) return setError(t("Введите почту в формате name@example.com."));
    if (mode === "register" && password.length < PASSWORD_MIN) return setError(t("Пароль — не короче 8 символов."));
    if (!password) return setError(t("Введите пароль."));
    if (LEGAL_CONSENT_REQUIRED && mode === "register" && !acceptTerms) return setError(t("Чтобы зарегистрироваться, примите условия Пользовательского соглашения, Лицензионных условий и Политики допустимого использования."));
    if (LEGAL_CONSENT_REQUIRED && mode === "register" && !acceptPdn) return setError(t("Чтобы зарегистрироваться, дайте согласие на обработку персональных данных."));
    setError(null);
    try {
      const result = mode === "login"
        ? await login({ email: cleanEmail, password }).unwrap()
        : await register({ email: cleanEmail, password, name: name.trim() || undefined, ...(LEGAL_CONSENT_REQUIRED ? { legal_acceptance: { ...LEGAL_ACCEPTANCE } } : {}) }).unwrap();
      reachGoal(mode === "register" ? "signup_done" : "login_done");
      const moved = result.claimed_conversations;
      authStore.signIn(result.token, result.user, moved > 0 ? t("Объекты этого браузера перенесены в аккаунт: {n}.", { n: moved }) : null);
      // Списки объектов и чатов перечитываются уже от имени аккаунта
      store.dispatch(baseApi.util.resetApiState());
    } catch (err) {
      setError(errorText(err, mode));
    }
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-4 px-6 pb-6">
      {mode === "register" && (
        <div>
          <label htmlFor="auth-name" className={label}>{t("Имя")}</label>
          <input id="auth-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder={t("Как к вам обращаться")} className={field} />
        </div>
      )}
      <div>
        <label htmlFor="auth-email" className={label}>{t("Почта")}</label>
        <input id="auth-email" type="email" value={email} maxLength={254} onChange={(e) => { setEmail(e.target.value); setError(null); }} autoComplete="email" placeholder="name@example.com" className={field} autoFocus />
      </div>
      <div>
        <label htmlFor="auth-password" className={label}>{t("Пароль")}</label>
        <div className="relative">
          <input
            id="auth-password"
            type={showPassword ? "text" : "password"}
            value={password}
            maxLength={256}
            onChange={(e) => { setPassword(e.target.value); setError(null); }}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            placeholder={mode === "register" ? t("Не короче 8 символов") : ""}
            aria-describedby={mode === "register" ? "auth-password-hint" : undefined}
            className={`${field} pr-11`}
          />
          <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? t("Скрыть пароль") : t("Показать пароль")} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-2 text-muted hover:text-ink">
            {showPassword ? <EyeOff className="h-4 w-4" strokeWidth={1.8} /> : <Eye className="h-4 w-4" strokeWidth={1.8} />}
          </button>
        </div>
        {mode === "register" && (
          <p id="auth-password-hint" className="mt-1.5 text-xs leading-relaxed text-muted">
            {t("Не короче 8 символов. Простые и утёкшие пароли, например 12345678 или qwerty123, не подойдут.")}
          </p>
        )}
      </div>

      {mode === "register" && (
        <div className={`space-y-3 ${LEGAL_CONSENT_REQUIRED ? "" : "opacity-50"}`}>
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-ink-2">
            <input type="checkbox" disabled={!LEGAL_CONSENT_REQUIRED} checked={acceptTerms} onChange={(e) => { setAcceptTerms(e.target.checked); setError(null); }} className={checkbox} />
            <span>
              {withDocLinks("Принимаю условия {terms}, {license} и {aup}", {
                terms: ["terms", "Пользовательского соглашения"],
                license: ["license", "Лицензионных условий"],
                aup: ["aup", "Политики допустимого использования"],
              })}
            </span>
          </label>
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed text-ink-2">
            <input type="checkbox" disabled={!LEGAL_CONSENT_REQUIRED} checked={acceptPdn} onChange={(e) => { setAcceptPdn(e.target.checked); setError(null); }} className={checkbox} />
            <span>
              {withDocLinks("Даю {consent} на условиях {privacy}", {
                consent: ["consent", "согласие на обработку персональных данных"],
                privacy: ["privacy", "Политики обработки персональных данных"],
              })}
            </span>
          </label>
        </div>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      {/* Без обоих согласий кнопка выглядит неактивной, но нажатие показывает, чего не хватает */}
      <button
        type="submit"
        disabled={busy}
        aria-disabled={legalMissing || undefined}
        className={`w-full rounded-full bg-accent-strong py-3 text-sm font-medium text-white transition-colors disabled:opacity-50 ${legalMissing ? "cursor-not-allowed opacity-50" : "enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active"}`}
      >
        {busy ? t("Подождите…") : mode === "login" ? t("Войти") : t("Зарегистрироваться")}
      </button>
      {mode === "login" && (
        <p className="text-center text-xs leading-relaxed text-muted">
          {withDocLinks("Продолжая, вы подтверждаете, что ознакомились с {terms} и {privacy}.", {
            terms: ["terms", "Пользовательским соглашением"],
            privacy: ["privacy", "Политикой обработки персональных данных"],
          })}
        </p>
      )}
      <p className="text-center text-sm text-muted">
        {mode === "login" ? t("Нет аккаунта?") : t("Уже есть аккаунт?")}{" "}
        <button type="button" onClick={() => authStore.openDialog(mode === "login" ? "register" : "login")} className="font-medium text-accent-text hover:underline">
          {mode === "login" ? t("Зарегистрироваться") : t("Войти")}
        </button>
      </p>
    </form>
  );
}

/** Обновляет данные аккаунта с сервера при загрузке страницы (и замечает истёкший токен) */
function MeRefresher() {
  const { data } = useGetMeQuery();
  useEffect(() => {
    if (data) authStore.setUser(data);
  }, [data]);
  return null;
}

/** T180: после входа — на страницу, где гость начал действие; продолжает его сам компонент (takeIntent) */
function IntentReturn() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  useEffect(() => {
    const path = returnPath();
    if (path && path !== pathname + search) navigate(path);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- только в момент входа
  }, []);
  return null;
}

export default function AuthDialog() {
  const { dialog, token, gate, notice, reason } = useAuth();

  useEffect(() => {
    if (!dialog) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") authStore.closeDialog(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dialog]);

  return (
    <>
      {token && <MeRefresher />}
      {token && <IntentReturn />}
      {/* T132: экран-ограничение пробного режима или тарифа и сообщение «История перенесена» — ленивый чанк */}
      {(gate || notice) && <AccessSlot ui="host" />}
      {dialog && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40" onClick={authStore.closeDialog} />
          <div role="dialog" aria-modal="true" aria-labelledby="auth-title" className="thin-scroll relative max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-card shadow-[0_24px_64px_rgb(0_0_0/0.22)] ring-1 ring-line/70">
            <div className="flex items-start justify-between gap-3 px-6 pb-4 pt-6">
              <div>
                <h2 id="auth-title" className="text-xl font-medium tracking-tight text-ink">{reason ? t("Зарегистрируйтесь или войдите") : dialog === "login" ? t("Вход в аккаунт") : t("Регистрация")}</h2>
                <p className="mt-1 text-sm text-muted">{reason === "profile" ? t("Профиль, объекты и настройки доступны в аккаунте. Регистрация бесплатная.") : reason ? t("Создавать объекты можно только в аккаунте. Это бесплатно; введённое сохранится, после входа вы вернётесь к действию.") : dialog === "login" ? t("Войдите по почте и паролю.") : t("Создайте аккаунт по почте и паролю.")}</p>
              </div>
              <button type="button" onClick={authStore.closeDialog} aria-label={t("Закрыть")} className="rounded-lg p-1.5 text-ink-2 hover:bg-panel-2">
                <X className="h-5 w-5" strokeWidth={1.7} />
              </button>
            </div>
            <AuthForm key={dialog} mode={dialog} />
          </div>
        </div>
      )}
    </>
  );
}
