/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  /** «1» — включить ограничение FREE в Студии (T118), по умолчанию выключено */
  readonly VITE_STUDIO_FREE_LIMIT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
