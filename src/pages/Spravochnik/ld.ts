import seo from "../../seo/pages.json";
import { mdToPlain, texToPlain, type FaqItem, type SpravPage } from "../../spravochnik/content";
import { sectionById } from "../../spravochnik/sections";
import type { Lang } from "../../i18n/i18n";
import type { LabVars } from "./calculators/types";

/** JSON-LD, хлебные крошки и запрос в Лабораторию для страниц справочника (без React) */

export const SITE = seo.origin;
export const ORG = { "@type": "Organization", name: "АО «ЗАПУСК»", alternateName: "ZAPUSK", url: `${SITE}/` };

/** Название справочника в JSON-LD на языке страницы */
const HUB_NAME: Record<Lang, string> = { ru: "Инженерный справочник ЗАПУСК", en: "ZAPUSK Engineering Reference", zh: "ZAPUSK 工程手册" };
export const hubName = (lang: Lang) => HUB_NAME[lang];

export type { Crumb } from "../../seo/breadcrumbs";
import type { Crumb } from "../../seo/breadcrumbs";

/** inLanguage и адрес — версии на языке статьи (?lang= для en/zh, как в hreflang) */
export function articleLd(p: SpravPage, lang: Lang = "ru") {
  const query = lang === "ru" ? "" : `?lang=${lang}`;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: p.h1,
    description: p.description,
    inLanguage: lang,
    datePublished: p.updated,
    dateModified: p.updated,
    author: ORG,
    publisher: ORG,
    image: seo.defaultImage,
    mainEntityOfPage: { "@type": "WebPage", "@id": SITE + p.path + query },
    isPartOf: { "@type": "CollectionPage", name: hubName(lang), url: `${SITE}/spravochnik${query}` },
  };
}

export const faqLd = (faq: FaqItem[]) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faq.map((f) => ({ "@type": "Question", name: mdToPlain(f.q), acceptedAnswer: { "@type": "Answer", text: mdToPlain(f.a) } })),
});

export const crumbsFor = (p: SpravPage): Crumb[] => {
  const s = sectionById(p.section)!;
  return [{ name: "Справочник", path: "/spravochnik" }, { name: s.title, path: `/spravochnik/${s.id}` }, { name: p.h1, path: p.path }];
};

/** Готовый запрос в Лабораторию: формулы — простым текстом, значения калькулятора вместо {…} */
export function fillPrompt(template: string, vars: LabVars) {
  let s = template;
  for (const [from, to] of vars) s = s.split(from).join(to);
  return s.replace(/\\\((.+?)\\\)/g, (_, tex: string) => texToPlain(tex));
}
