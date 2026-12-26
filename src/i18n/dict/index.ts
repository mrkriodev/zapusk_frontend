import type { Lang } from "../i18n";
import core from "./core";
import shell from "./shell";
import lab from "./lab";
import cad from "./cad";
import ideas from "./ideas";
import modelplace from "./modelplace";
import knowledge from "./knowledge";
import factory from "./factory";
import localDocs from "./localDocs";
import legal from "./legal";
import activity from "./activity";
import studio from "./studio";
import studioAccess from "./studioAccess";
import studioCompare from "./studioCompare";
import studioFields from "./studioFields";
import cadCompare from "./cadCompare";
import access from "./access";
import plan from "./plan";
import userFiles from "./userFiles";
import chatFiles from "./chatFiles";
import team from "./team";
import projects from "./projects";
import projectLinks from "./projectLinks";
import projectFiles from "./projectFiles";
import notifications from "./notifications";
import billing from "./billing";
import analytics from "./analytics";
import help from "./help";
import marketing from "./marketing";
import spravochnik from "./spravochnik";
import landing from "./landing";
import labDna from "./labDna";
import labLaunch from "./labLaunch";
import credits from "./credits";
import labVariants from "./labVariants";
import partPassport from "./partPassport";
import exportPackage from "./exportPackage";
import sources from "./sources";
import cadDownload from "./cadDownload";
import designSeries from "./designSeries";
import factoryAgent from "./factoryAgent";
import studioSheets from "./studioSheets";

type Dict = Record<string, string>;
export type DictPart = { en: Dict; zh: Dict };

// D2: partPassport первым — общие слова («Сохранить», «Все») остаются с прежним переводом
const parts: DictPart[] = [partPassport, core, shell, lab, cad, ideas, modelplace, knowledge, factory, legal, activity, studio, studioAccess, studioCompare, studioFields, cadCompare, access, plan, userFiles, chatFiles, notifications, analytics, help, marketing, billing, spravochnik, landing, labDna, labLaunch, credits, exportPackage, labVariants, sources, cadDownload, designSeries];
// T47 1г-1: «Агент» фабриканта — за флагом VITE_FACTORY_AGENT_ENABLED
if (import.meta.env.VITE_FACTORY_AGENT_ENABLED === "1") parts.push(factoryAgent);
// Тарифы v2: команда «Бюро» за флагом оплаты
if (import.meta.env.VITE_BILLING_ENABLED === "1") parts.push(team);
if (import.meta.env.VITE_ENABLE_KOMPAS_LAB === "1") parts.push(localDocs);
// С1: режим «Лист» в Студии — за флагом VITE_STUDIO_SHEETS_ENABLED
if (import.meta.env.VITE_STUDIO_SHEETS_ENABLED === "1") parts.push(studioSheets);
// P2: «Проекты» и @id в профиле — за флагом VITE_PROJECTS_ENABLED
if (import.meta.env.VITE_PROJECTS_ENABLED === "1") parts.push(projects, projectLinks, projectFiles);

export const dictionaries: Record<Exclude<Lang, "ru">, Dict> = {
  en: Object.assign({}, ...parts.map((p) => p.en)),
  zh: Object.assign({}, ...parts.map((p) => p.zh)),
};
