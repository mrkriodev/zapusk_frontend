import seo from "../../seo/pages.json";
import { mdToPlain, texToPlain, type FaqItem, type SpravPage } from "../../spravochnik/content";
import { sectionById } from "../../spravochnik/sections";
import type { LabVars } from "./calculators/types";

/** JSON-LD, хлебные крошки и запрос в Лабораторию для страниц справочника (без React) */

export const SITE = seo.origin;
export const ORG = { "@type": "Organization", name: "АО «ЗАПУСК»", alternateName: "ZAPUSK", url: `${SITE}/` };

export type Crumb = { name: string; path: string };

export const breadcrumbLd = (items: Crumb[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: SITE + c.path })),
});

export function articleLd(p: SpravPage) {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: p.h1,
    description: p.description,
    inLanguage: "ru",
    datePublished: p.updated,
    dateModified: p.updated,
    author: ORG,
    publisher: ORG,
    image: seo.defaultImage,
    mainEntityOfPage: { "@type": "WebPage", "@id": SITE + p.path },
    isPartOf: { "@type": "CollectionPage", name: "Инженерный справочник ЗАПУСК", url: `${SITE}/spravochnik` },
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
