import { Link } from "react-router-dom";
import { t } from "../i18n/i18n";
import { SHOW_OPEN_SOURCE } from "../config/features";
import { COMPANY } from "../company/company";
import { openCookieSettings } from "../analytics/consent";
import { metrikaAvailable } from "../analytics/metrika";

/** Футер главной «/» (08.12, задача Игоря): ссылки из нижнего угла сайдбара, по колонкам. С 09.12 это единственное место
 *  для «Инструкции», «Тарифов», «О компании», «Документов», «Справочника» и «Настроек cookie»: в сайдбаре их нет нигде. testid — footer-*. */
const link = "text-[14px] text-ink-2 transition-colors hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const col = "min-w-0";
const head = "mb-3 text-[13px] font-medium text-muted";

export default function SiteFooter() {
  return (
    <footer data-testid="site-footer" className="mt-28 border-t border-line pt-10 sm:mt-40">
      <nav aria-label={t("Ссылки сайта")} className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
        <div className={col}>
          <h2 className={head}>{t("Платформа")}</h2>
          <ul className="space-y-2">
            <li><Link to="/help" data-testid="footer-help" className={link}>{t("Инструкция")}</Link></li>
            <li><Link to="/pricing" data-testid="footer-pricing" className={link}>{t("Тарифы")}</Link></li>
            <li><Link to="/spravochnik" data-testid="footer-spravochnik" className={link}>{t("Справочник")}</Link></li>
            {SHOW_OPEN_SOURCE && <li><Link to="/open-source" data-testid="footer-open-source" className={link}>{t("Открытое ПО")}</Link></li>}
          </ul>
        </div>
        <div className={col}>
          <h2 className={head}>{t("Компания")}</h2>
          <ul className="space-y-2">
            <li><Link to="/about" data-testid="footer-about" className={link}>{t("О компании")}</Link></li>
            <li><a href={`mailto:${COMPANY.email}`} data-testid="footer-email" className={link}>{COMPANY.email}</a></li>
          </ul>
        </div>
        <div className={col}>
          <h2 className={head}>{t("Правовая информация")}</h2>
          <ul className="space-y-2">
            <li><Link to="/legal" data-testid="footer-legal" className={link}>{t("Документы")}</Link></li>
            {/* Снова открывает баннер cookie — только если в сборке есть счётчик Метрики */}
            {metrikaAvailable() && (
              <li>
                <button type="button" data-testid="footer-cookie-settings" onClick={() => openCookieSettings()} className={`${link} text-left`}>
                  {t("Настройки cookie")}
                </button>
              </li>
            )}
          </ul>
        </div>
      </nav>
      <p data-testid="footer-copyright" className="mt-10 text-[13px] text-muted">
        {t("© {year} АО «ЗАПУСК»", { year: String(new Date().getFullYear()) })}
      </p>
    </footer>
  );
}
