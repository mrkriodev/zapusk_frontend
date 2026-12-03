/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** Номер счётчика Яндекс Метрики; пусто — счётчик не подключается */
  readonly VITE_YM_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
