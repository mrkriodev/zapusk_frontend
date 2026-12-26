/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** T47 1г-1: «1» — показать раздел «Агент» в кабинете фабриканта */
  readonly VITE_FACTORY_AGENT_ENABLED?: string;
  /** «1» — включить ограничение FREE в Студии (T118), по умолчанию выключено */
  readonly VITE_STUDIO_FREE_LIMIT?: string;
  /** «1» — показать кнопку оплаты тарифа (T133), по умолчанию выключено: «Оплата скоро» */
  readonly VITE_BILLING_ENABLED?: string;
  /** «1» — экран «Мои файлы» и метки источника в ответах (T146), по умолчанию выключено */
  readonly VITE_USER_FILES_ENABLED?: string;
  /** D2: технический паспорт детали поверх чертежа в «Моих файлах» */
  readonly VITE_PART_PASSPORT_ENABLED?: string;
  /** С1: режим «Лист» в Студии для чертежей из «Моих файлов», по умолчанию выключено */
  readonly VITE_STUDIO_SHEETS_ENABLED?: string;
  /** Номер счётчика Яндекс Метрики. Пусто — Метрика и баннер cookie не подключаются */
  readonly VITE_YM_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
