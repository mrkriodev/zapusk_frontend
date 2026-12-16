import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { FileCheck2, LogOut } from "lucide-react";
import type { FetchBaseQueryError } from "@reduxjs/toolkit/query";
import { t } from "../../i18n/i18n";
import { authStore, useAuth, type AccountUser } from "../../auth/authStore";
import { baseApi } from "../../api/baseApi";
import { store } from "../../store/store";
import { useAcceptLegalMutation, useLogoutMutation } from "../../api/repository/AuthApi";
import { LegalConsentFields } from "./LegalConsent";
import { legalAcceptance } from "./legalLinks";

/** Что просит сервер: legal_reaccept (["terms_bundle"], ["pdn_consent"] или оба). Без списка — оба.
 *  Если согласие на ПДн отозвано (pdn_consent_revoked), его повторно не просим — сервер так же исключает pdn_consent. */
const reacceptNeeds = (user: AccountUser | null | undefined) => {
  const list = user?.legal_reaccept;
  const has = (k: "terms_bundle" | "pdn_consent") => (list && list.length ? list.includes(k) : true);
  const pdn = has("pdn_consent") && !user?.pdn_consent_revoked;
  return { terms: has("terms_bundle") || !pdn, pdn };
};

const errorText = (error: unknown) => {
  const e = error as FetchBaseQueryError | undefined;
  const code = (e?.data as { detail?: { code?: string } } | undefined)?.detail?.code;
  if (code === "legal_version_outdated" || code === "legal_version_unknown") return t("Документы снова обновились. Обновите страницу, чтобы прочитать актуальные редакции.");
  // Своё сообщение окна: message сервера («Для регистрации нужно…») написан для формы регистрации — его не показываем
  if (code === "legal_acceptance_required") return t("Чтобы продолжить, отметьте согласия.");
  if (e?.status === 404 || e?.status === 405) return t("Повторное принятие документов пока не подключено на сервере.");
  if (e?.status === "FETCH_ERROR" || e?.status === "TIMEOUT_ERROR") return t("Нет связи с сервером. Попробуйте ещё раз.");
  return t("Не удалось сохранить согласие. Попробуйте ещё раз.");
};

/** Legal v2: принятые редакции документов устарели (legal_reaccept_required в /users/me или 403 от API).
 *  Окно поверх всего приложения, закрыть нельзя: только принять отметки (те, что просит сервер) или выйти из аккаунта. */
export default function LegalReacceptDialog() {
  const { user } = useAuth();
  // 422 legal_acceptance_required с missing: сервер просит больше, чем было в legal_reaccept (данные устарели) —
  // показываем и недостающие отметки
  const [more, setMore] = useState<{ terms?: boolean; pdn?: boolean }>({});
  const base = reacceptNeeds(user);
  const need = { terms: base.terms || !!more.terms, pdn: base.pdn || !!more.pdn };
  const [terms, setTerms] = useState(false);
  const [pdn, setPdn] = useState(false);
  const [tried, setTried] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accept, acceptState] = useAcceptLegalMutation();
  const [logout, logoutState] = useLogoutMutation();
  const busy = acceptState.isLoading || logoutState.isLoading;
  const box = useRef<HTMLFormElement>(null);
  const missing = (need.terms && !terms) || (need.pdn && !pdn);

  // Фокус — в окно; фон не прокручивается
  useEffect(() => {
    box.current?.querySelector<HTMLInputElement>("input[type=checkbox]")?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // Tab не уходит из окна, Escape окно не закрывает
  const onKeyDown = (e: KeyboardEvent<HTMLFormElement>) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); return; }
    if (e.key !== "Tab" || !box.current) return;
    const items = [...box.current.querySelectorAll<HTMLElement>("input, a[href], button:not([disabled])")];
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (missing) setTried(true);
    if (need.terms && !terms) return setError(t("Чтобы продолжить, примите условия Пользовательского соглашения, Лицензионных условий и Политики допустимого использования."));
    if (need.pdn && !pdn) return setError(t("Чтобы продолжить, дайте согласие на обработку персональных данных."));
    setError(null);
    try {
      const { terms_version, pdn_consent_version, lang } = legalAcceptance();
      const user = await accept({ ...(need.terms ? { terms_version } : {}), ...(need.pdn ? { pdn_consent_version } : {}), lang }).unwrap();
      authStore.reacceptDone({ ...user, legal_reaccept_required: false });
      // Запросы, которые сервер отклонил до принятия, перечитываются
      store.dispatch(baseApi.util.resetApiState());
    } catch (err) {
      const detail = ((err as FetchBaseQueryError | undefined)?.data as { detail?: { code?: string; missing?: string[] } } | undefined)?.detail;
      if (detail?.code === "legal_acceptance_required") {
        const missing = detail.missing ?? [];
        setMore((m) => ({ terms: m.terms || missing.includes("terms_version"), pdn: m.pdn || missing.includes("pdn_consent_version") }));
        setTried(true);
      }
      setError(errorText(err));
    }
  };

  const signOut = async () => {
    try {
      await logout().unwrap();
    } catch {
      // Токен всё равно забываем в этом браузере
    }
    authStore.signOut();
    store.dispatch(baseApi.util.resetApiState());
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4" data-testid="legal-reaccept">
      <div className="absolute inset-0 bg-black/50" aria-hidden="true" />
      <form
        ref={box}
        noValidate
        onSubmit={submit}
        onKeyDown={onKeyDown}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reaccept-title"
        aria-describedby="reaccept-text"
        className="thin-scroll relative max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-card px-6 pb-6 pt-6 shadow-[0_24px_64px_rgb(0_0_0/0.22)] ring-1 ring-line/70"
      >
        <div className="mb-4 flex items-start gap-3">
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent-text">
            <FileCheck2 className="h-5 w-5" strokeWidth={1.8} />
          </span>
          <div>
            <h2 id="reaccept-title" className="text-xl font-medium tracking-tight text-ink">{t("Документы платформы обновлены")}</h2>
            <p id="reaccept-text" className="mt-1 text-sm leading-relaxed text-muted">
              {t("Мы выпустили новые редакции документов. Чтобы продолжить работу, ознакомьтесь с ними и примите — тексты открываются по ссылкам в новой вкладке. Без принятия можно только выйти из аккаунта.")}
            </p>
          </div>
        </div>

        <LegalConsentFields
          terms={terms}
          pdn={pdn}
          show={need}
          invalid={tried}
          onTerms={(v) => { setTerms(v); setError(null); }}
          onPdn={(v) => { setPdn(v); setError(null); }}
        />

        {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}

        <div className="mt-5 flex flex-col gap-2">
          <button
            type="submit"
            disabled={busy}
            aria-disabled={missing || undefined}
            data-testid="reaccept-submit"
            className={`w-full rounded-full bg-accent-strong py-3 text-sm font-medium text-white transition-colors disabled:opacity-50 ${missing ? "cursor-not-allowed opacity-50" : "enabled:hover:bg-accent-strong-hover enabled:active:bg-accent-strong-active"}`}
          >
            {acceptState.isLoading ? t("Подождите…") : t("Принять и продолжить")}
          </button>
          <button type="button" onClick={signOut} disabled={busy} data-testid="reaccept-logout" className="flex w-full items-center justify-center gap-2 rounded-full bg-panel-2 py-3 text-sm font-medium text-ink transition-colors hover:bg-panel-3 disabled:opacity-50">
            <LogOut className="h-4 w-4" strokeWidth={1.8} />
            {t("Выйти из аккаунта")}
          </button>
        </div>
      </form>
    </div>
  );
}
