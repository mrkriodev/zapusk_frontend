/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  /** T47 1г-1: «Агенты фабрикантов» показаны по умолчанию; «0» — скрыть */
  readonly VITE_FACTORY_AGENT_ENABLED?: string
}
