/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** «1» — включить ограничение FREE в Студии (T118), по умолчанию выключено */
  readonly VITE_STUDIO_FREE_LIMIT?: string;
  /** Номер счётчика Яндекс Метрики; пусто — счётчик не подключается */
  readonly VITE_YM_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
