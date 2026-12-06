/** Версии юридических документов, которые пользователь принимает при регистрации.
 *  При выпуске новой редакции документа поднимите версию и пересоберите HTML (scripts/build-legal.sh). */
export const LEGAL_TERMS_VERSION = "1";
export const LEGAL_PDN_CONSENT_VERSION = "1";

/** Пока документы — проекты: отметки согласий показываются неактивными и не обязательны для регистрации,
 *  а legal_acceptance не отправляется. Включить (true) после публикации финальных редакций и сохранения согласий на бэкенде. */
export const LEGAL_CONSENT_REQUIRED = false;

/** Плашка «Проект документа» на /legal и /legal/*: true, пока тексты не финальные.
 *  Снять (false) вместе с публикацией финальных редакций — тот же момент, что и LEGAL_CONSENT_REQUIRED = true. */
export const LEGAL_DOCS_DRAFT = true;

export const LEGAL_ACCEPTANCE = {
  terms_version: LEGAL_TERMS_VERSION,
  pdn_consent_version: LEGAL_PDN_CONSENT_VERSION,
} as const;

export type LegalDocSlug = "terms" | "license" | "aup" | "privacy" | "consent" | "offer" | "refund";

/** Документы платформы: адрес страницы /legal/<slug>, файл public/legal-docs/<slug>.html (не public/legal: каталог перекрыл бы SPA-роут /legal в nginx и vite preview). Названия — ключи t(). */
export const LEGAL_DOCS: { slug: LegalDocSlug; title: string; description: string; /** Редакция утверждена — без плашки «Проект документа» */ final?: boolean }[] = [
  { slug: "terms", title: "Пользовательское соглашение", description: "Правила использования платформы, права и обязанности сторон." },
  { slug: "license", title: "Лицензионные условия", description: "Права на модели, результаты работы ИИ и материалы платформы." },
  { slug: "aup", title: "Политика допустимого использования", description: "Что запрещено размещать и делать на платформе." },
  { slug: "privacy", title: "Политика обработки персональных данных", description: "Какие данные мы обрабатываем, зачем и как их защищаем." },
  { slug: "consent", title: "Согласие на обработку персональных данных", description: "Текст согласия, которое пользователь даёт при регистрации." },
  // T179: оплата тарифов через СБП. Редакция от 06.12.2026 утверждена Игорем — без плашки «Проект документа».
  { slug: "offer", title: "Публичная оферта", description: "Условия оплаты тарифов и пакетов, автопродление подписки.", final: true },
  { slug: "refund", title: "Правила возврата денежных средств", description: "Как рассчитывается и оформляется возврат за тарифы и пакеты.", final: true },
];

export const legalPath = (slug: LegalDocSlug) => `/legal/${slug}`;
