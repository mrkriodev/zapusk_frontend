import { helpArticles, helpPath } from "../help/articles";
import { SPRAV_PAGES } from "../spravochnik/content";

/**
 * Перелинковка «Инструкция» ↔ справочник (SEO, одобрено 09.12): блок «См. также» внутри статьи, не в меню и не в футере.
 * Источник один — статья «Инструкции» → страницы справочника; обратные ссылки (справочник → статьи) строятся отсюда же.
 * Адреса проверяет e2e site_seo_links.py: каждая страница существует.
 */
const HELP_TO_SPRAV: Record<string, string[]> = {
  // Лаборатория: прочностной расчёт FEM и расчёты, которые можно продолжить в Лаборатории
  laboratory: [
    "/spravochnik/raschety/raschet-balki-na-prochnost",
    "/spravochnik/raschety/progib-balki",
    "/spravochnik/raschety/moment-inercii-secheniya",
    "/spravochnik/raschety/poteri-davleniya-v-truboprovode",
    "/spravochnik/svoystva/predel-tekuchesti",
  ],
  // Ядро знаний: прочностные, гидравлические и тепловые основы
  knowledge: [
    "/spravochnik/svoystva/modul-yunga",
    "/spravochnik/svoystva/koefficient-puassona",
    "/spravochnik/svoystva/chislo-reynoldsa",
    "/spravochnik/formuly/uravnenie-bernulli",
    "/spravochnik/formuly/uravnenie-sostoyaniya-idealnogo-gaza",
  ],
  // Фабрика: материалы изготовления
  factory: [
    "/spravochnik/materialy/stal-12h18n10t",
    "/spravochnik/materialy/stal-09g2s",
    "/spravochnik/materialy/stal-40h",
    "/spravochnik/materialy/splav-d16t",
    "/spravochnik/svoystva/plotnost-stali",
  ],
};

export type SeeAlsoLink = { path: string; title: string };

/** Страницы справочника для статьи «Инструкции» */
export function spravForHelp(slug: string): SeeAlsoLink[] {
  return (HELP_TO_SPRAV[slug] ?? []).flatMap((path) => {
    const page = SPRAV_PAGES.find((p) => p.path === path);
    return page ? [{ path: page.path, title: page.h1 }] : [];
  });
}

/** Статьи «Инструкции», которые ссылаются на страницу справочника (статьи, скрытые флагами сборки, — без ссылок) */
export function helpForSprav(path: string): SeeAlsoLink[] {
  return helpArticles.filter((a) => HELP_TO_SPRAV[a.slug]?.includes(path)).map((a) => ({ path: helpPath(a.slug), title: a.title }));
}
