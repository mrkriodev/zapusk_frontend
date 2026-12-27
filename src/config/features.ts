import features from "./features.json";

/** «Открытое ПО» в меню, «Инструкции», sitemap и пререндере. Вернуть раздел — true в features.json */
export const SHOW_OPEN_SOURCE: boolean = features.SHOW_OPEN_SOURCE;

/** P2 (ТЗ 9.6): раздел «Проекты» — за флагом сборки VITE_PROJECTS_ENABLED, пока backend P1 не выкатан */
export const PROJECTS: boolean = import.meta.env.VITE_PROJECTS_ENABLED === "1";

/** T47 1г-1: раздел «Агент» в кабинете фабриканта — за флагом сборки VITE_FACTORY_AGENT_ENABLED; update.sh включает его по умолчанию, выключить — VITE_FACTORY_AGENT_ENABLED=0 */
export const FACTORY_AGENT_ENABLED: boolean = import.meta.env.VITE_FACTORY_AGENT_ENABLED === "1";
