/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** «1» — включить ограничение FREE в Студии (T118), по умолчанию выключено */
  readonly VITE_STUDIO_FREE_LIMIT?: string;
  /** «1» — показать кнопку оплаты тарифа (T133), по умолчанию выключено: «Оплата скоро» */
  readonly VITE_BILLING_ENABLED?: string;
  /** «1» — экран «Мои файлы» и метки источника в ответах (T146), по умолчанию выключено */
  readonly VITE_USER_FILES_ENABLED?: string;
  /** Номер счётчика Яндекс Метрики. Пусто — Метрика и баннер cookie не подключаются */
  readonly VITE_YM_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Переведённые статьи справочника по языкам: ["<раздел>/<slug>", …] — vite.config.ts (spravTranslations) */
declare const __SPRAV_TRANSLATIONS__: Record<"en" | "zh", string[]>;
