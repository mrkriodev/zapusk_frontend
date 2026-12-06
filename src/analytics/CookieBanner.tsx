import { Cookie } from "lucide-react";
import { Link } from "react-router-dom";
import { t } from "../i18n/i18n";
import { useConsent, useCookieSettingsOpen } from "./consent";
import { chooseConsent, metrikaAvailable } from "./metrika";

const btn = "inline-flex h-10 items-center justify-center whitespace-nowrap rounded-full px-4 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/** Баннер согласия на cookie. Показывается, пока нет выбора (и повторно — по ссылке «Настройки cookie»), и только если в сборке есть счётчик Метрики (VITE_YM_ID),
 *  а посетитель — не бот и не пререндер. «Принять» включает Метрику, «Только необходимые» — нет. */
export default function CookieBanner() {
  const consent = useConsent();
  const reopened = useCookieSettingsOpen();
  if ((consent && !reopened) || !metrikaAvailable()) return null;
  return (
    <section
      role="region"
      aria-label={t("Cookie на сайте")}
      data-testid="cookie-banner"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex justify-center p-3 sm:p-4"
    >
      <div className="pointer-events-auto flex w-full max-w-3xl flex-col gap-3 rounded-2xl bg-card p-4 shadow-[0_12px_40px_rgb(0_0_0/0.16)] ring-1 ring-line/70 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
        <span aria-hidden className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text sm:flex">
          <Cookie className="h-5 w-5" strokeWidth={1.7} />
        </span>
        <p className="min-w-0 flex-1 text-sm leading-relaxed text-ink-2">
          {t("Мы используем необходимые cookie для работы сайта, а с вашего согласия — Яндекс Метрику, чтобы понимать, как улучшить платформу.")}{" "}
          <Link to="/legal/privacy" className="font-medium text-accent-text underline-offset-2 hover:text-accent-text-hover hover:underline">
            {t("Политика обработки персональных данных")}
          </Link>
        </p>
        <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
          <button type="button" data-testid="cookie-necessary" aria-pressed={consent === "necessary"} onClick={() => chooseConsent("necessary")} className={`${btn} bg-panel-2 text-ink hover:bg-panel-3`}>
            {t("Только необходимые")}
          </button>
          <button type="button" data-testid="cookie-accept" aria-pressed={consent === "all"} onClick={() => chooseConsent("all")} className={`${btn} bg-accent-strong text-white hover:bg-accent-strong-hover active:bg-accent-strong-active`}>
            {t("Принять")}
          </button>
        </div>
      </div>
    </section>
  );
}
