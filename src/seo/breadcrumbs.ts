import seo from "./pages.json";

/** Хлебные крошки: справочник, «Инструкция» и документы (SEO: BreadcrumbList в JSON-LD и видимая цепочка на странице) */
export type Crumb = { name: string; path: string };

/** schema.org BreadcrumbList: позиции с 1, item — абсолютный адрес; последний пункт — текущая страница */
export const breadcrumbLd = (items: Crumb[]) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: seo.origin + c.path })),
});
