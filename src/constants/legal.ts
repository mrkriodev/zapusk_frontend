/** Версии юридических документов, которые пользователь принимает при регистрации.
 *  При выпуске новой редакции документа поднимите версию и пересоберите HTML (scripts/build-legal.sh). */
export const LEGAL_TERMS_VERSION = "2";
export const LEGAL_PDN_CONSENT_VERSION = "2";
/** Согласие на распространение имени автора в Моделплейсе (ст. 10.1 152-ФЗ, /legal/consent-modelplace): уходит
 *  author_name_consent_version в POST /listings и PUT /listings/{id}/author-name, когда имя включают */
export const LEGAL_MODELPLACE_CONSENT_VERSION = "1";

/** Отметки согласий в окне регистрации активны и обязательны (решение Игоря), в POST /auth/register уходит
 *  legal_acceptance {terms_version, pdn_consent_version}. Сервер до feature/legal-acceptance лишнее поле игнорирует
 *  (RegisterRequest без extra=forbid). false — отметки неактивны, legal_acceptance не отправляется. */
export const LEGAL_CONSENT_REQUIRED = true;

/** Плашка «Проект документа» на /legal и /legal/*. Редакция 2 (16.12.2026) утверждена Игорем 15.12.2026 — плашки нет.
 *  Вернуть true, только если снова публикуются проекты. */
export const LEGAL_DOCS_DRAFT = false;

export const LEGAL_ACCEPTANCE = {
  terms_version: LEGAL_TERMS_VERSION,
  pdn_consent_version: LEGAL_PDN_CONSENT_VERSION,
} as const;

export type LegalDocSlug = "terms" | "license" | "aup" | "privacy" | "consent" | "consent-modelplace" | "offer" | "refund";

/** Документы платформы: адрес страницы /legal/<slug>, файл public/legal-docs/<slug>.html (не public/legal: каталог перекрыл бы SPA-роут /legal в nginx и vite preview). Названия — ключи t(). */
export const LEGAL_DOCS: { slug: LegalDocSlug; title: string; description: string; /** Редакция утверждена — без плашки «Проект документа» */ final?: boolean }[] = [
  { slug: "terms", title: "Пользовательское соглашение", description: "Правила использования платформы, права и обязанности сторон." },
  { slug: "license", title: "Лицензионные условия", description: "Права на модели, результаты работы ИИ и материалы платформы." },
  { slug: "aup", title: "Политика допустимого использования", description: "Что запрещено размещать и делать на платформе." },
  { slug: "privacy", title: "Политика обработки персональных данных", description: "Какие данные мы обрабатываем, зачем и как их защищаем." },
  { slug: "consent", title: "Согласие на обработку персональных данных", description: "Текст согласия, которое пользователь даёт при регистрации." },
  { slug: "consent-modelplace", title: "Согласие на распространение имени в Моделплейсе", description: "Согласие показывать имя автора в карточке модели всем посетителям сайта.", final: true },
  // T179: оплата тарифов через СБП. Редакция от 06.12.2026 утверждена Игорем — без плашки «Проект документа».
  { slug: "offer", title: "Публичная оферта", description: "Условия оплаты тарифов и пакетов, автопродление подписки.", final: true },
  { slug: "refund", title: "Правила возврата денежных средств", description: "Как рассчитывается и оформляется возврат за тарифы и пакеты.", final: true },
];

export const legalPath = (slug: LegalDocSlug) => `/legal/${slug}`;
