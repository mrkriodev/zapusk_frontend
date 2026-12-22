import { Languages, Monitor, Moon, ServerOff, Sun } from "lucide-react";
import { useConsent, type Consent } from "../../analytics/consent";
import { chooseConsent as applyConsent, metrikaAvailable } from "../../analytics/metrika";
import { ACCOUNT_H1 } from "../../components/pageLayout";
import Layout from "../../components/Layout";
import { getLang, LANGS, setLang, t } from "../../i18n/i18n";
import { setThemePref, useTheme, useThemePref, type ThemePref } from "../../theme/theme";

const rowButton =
  "flex min-w-40 shrink-0 items-center justify-center gap-2 rounded-full bg-card px-4 py-2.5 text-[15px] font-medium text-ink ring-1 ring-line-strong transition-colors hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-accent";

export default function Settings() {
  const lang = getLang();
  const index = LANGS.findIndex((item) => item.code === lang);
  const currentLang = LANGS[index];
  const nextLang = LANGS[(index + 1) % LANGS.length];
  const theme = useTheme();
  const pref = useThemePref();
  const consent = useConsent();
  const consents: { value: Consent; label: string }[] = [
    { value: "all", label: t("Принять") },
    { value: "necessary", label: t("Только необходимые") },
  ];
  const chooseConsent = (value: Consent) => {
    if (value !== consent) applyConsent(value);
  };
  const themes: { value: ThemePref; label: string; Icon: typeof Sun }[] = [
    { value: "system", label: t("Как в системе"), Icon: Monitor },
    { value: "light", label: t("Светлая"), Icon: Sun },
    { value: "dark", label: t("Тёмная"), Icon: Moon },
  ];

  return (
    // h1 «Настройки» стоит сразу под шапкой — в шапке название не повторяем; отступ сверху как у остальных страниц кабинета
    <Layout liftContent={false}>
      <main className="thin-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-10 sm:px-6">
        <div className="mx-auto max-w-2xl">
          <h1 className={ACCOUNT_H1}>{t("Настройки")}</h1>

          <section className="mt-6 divide-y divide-line rounded-2xl bg-panel ring-1 ring-line/70">
            <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-lg font-medium tracking-tight text-ink">{t("Язык интерфейса")}</h2>
                <p className="mt-1 text-sm text-muted">{t("Нажмите, чтобы переключить: русский, английский, китайский.")}</p>
              </div>
              <button
                type="button"
                onClick={() => setLang(nextLang.code)}
                aria-label={t("Язык интерфейса: {current}. Переключить на {next}", { current: currentLang.label, next: nextLang.label })}
                className={rowButton}
              >
                <Languages className="h-4 w-4 text-accent" strokeWidth={1.8} />
                <span lang={currentLang.code}>{currentLang.label}</span>
              </button>
            </div>

            <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-lg font-medium tracking-tight text-ink">{t("Тема оформления")}</h2>
                <p className="mt-1 text-sm text-muted">{pref === "system" ? t("Сейчас как в системе: {theme}.", { theme: theme === "dark" ? t("тёмная") : t("светлая") }) : t("Выбрана вручную. «Как в системе» — тема меняется вместе с устройством.")}</p>
              </div>
              <div role="radiogroup" aria-label={t("Тема оформления")} data-theme-pref={pref} data-theme-now={theme}
                className="grid w-full shrink-0 grid-cols-[1.4fr_1fr_1fr] gap-1 rounded-full sm:w-auto sm:grid-cols-3 bg-card p-1 ring-1 ring-line-strong">
                {themes.map(({ value, label, Icon }) => {
                  const on = pref === value;
                  return (
                    <button key={value} type="button" role="radio" aria-checked={on} onClick={() => setThemePref(value)}
                      className={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-sm font-medium sm:px-3 transition-colors focus-visible:outline-2 focus-visible:outline-accent ${on ? "bg-accent-strong text-white" : "text-ink hover:bg-panel-2"}`}>
                      <Icon aria-hidden className={`hidden h-4 w-4 shrink-0 sm:block ${on ? "text-white" : "text-accent"}`} strokeWidth={1.8} />
                      <span className="truncate">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            {metrikaAvailable() && (
              <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-lg font-medium tracking-tight text-ink">{t("Cookie и аналитика")}</h2>
                  <p className="mt-1 text-sm text-muted">{consent === "all" ? t("Яндекс Метрика включена: вы приняли cookie аналитики.") : consent === "necessary" ? t("Только необходимые cookie: Яндекс Метрика не загружается.") : t("Выбор ещё не сделан: Яндекс Метрика не загружается.")}</p>
                </div>
                <div role="radiogroup" aria-label={t("Cookie и аналитика")} data-testid="settings-consent"
                  className="grid w-full shrink-0 grid-cols-2 gap-1 rounded-full bg-card p-1 ring-1 ring-line-strong sm:w-auto">
                  {consents.map(({ value, label }) => {
                    const on = consent === value;
                    return (
                      <button key={value} type="button" role="radio" aria-checked={on} onClick={() => chooseConsent(value)}
                        className={`min-w-0 truncate rounded-full px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent ${on ? "bg-accent-strong text-white" : "text-ink hover:bg-panel-2"}`}>
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
          <p className="mt-3 px-1 text-xs text-muted">{t("Ответы ИИ-инженера и ядро знаний остаются на языке, который возвращает сервер.")}</p>

          <section className="mt-4 flex items-start gap-3 rounded-2xl bg-panel p-5 ring-1 ring-line/70">
            <ServerOff className="mt-0.5 h-5 w-5 shrink-0 text-muted" strokeWidth={1.7} />
            <div>
              <p className="text-[15px] font-medium text-ink">{t("Аккаунт и данные")}</p>
              <p className="mt-1 text-sm text-muted">{t("Почта, смена пароля и экспорт данных появятся, когда сервер начнёт их поддерживать.")}</p>
            </div>
          </section>
        </div>
      </main>
    </Layout>
  );
}
