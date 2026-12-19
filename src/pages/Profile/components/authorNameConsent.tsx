import { withDocLinks } from "../../../components/auth/legalLinks";

/** Подпись согласия на распространение имени автора (текст юриста, /legal/consent-modelplace): одна и та же
 *  в окне размещения и в переключателе «Моих объектов». Ссылка — в новой вкладке, отметку не переключает. */
export const AUTHOR_NAME_CONSENT = "Показывать моё имя как автора этой модели всем посетителям сайта — даю {consent}";
/** Та же подпись без ссылки — для aria-label переключателя */
export const AUTHOR_NAME_CONSENT_PLAIN = "Показывать моё имя как автора этой модели всем посетителям сайта — даю согласие на распространение";

export const authorNameConsent = (template: string) =>
  withDocLinks(template, { consent: ["consent-modelplace", "согласие на распространение"] });
