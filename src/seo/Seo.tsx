import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import seo from "./pages.json";

/** Мета-теги страницы: title, description, canonical, robots, Open Graph и Twitter.
 *  В браузере ставятся в рантайме; при сборке scripts/prerender.mjs снимает готовый DOM — и они попадают в статический HTML. */
export type SeoProps = {
  title: string;
  description: string;
  /** Закрыть страницу от индексации (приватные разделы, 404): robots=noindex, без canonical */
  noindex?: boolean;
  /** Абсолютный адрес картинки превью (1200×630). По умолчанию — общий баннер og-image.png */
  image?: string;
  /** og:type, по умолчанию website */
  type?: string;
};

const SITE_ORIGIN = seo.origin;
const DEFAULT_OG_IMAGE = seo.defaultImage;

/** Адрес без параметров и хвостового слэша — для canonical и og:url */
const canonicalUrl = (pathname: string) => SITE_ORIGIN + (pathname.replace(/\/+$/, "") || "/");

function upsert(selector: string, create: () => HTMLElement, attr: string, value: string | null) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (value === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  el.setAttribute(attr, value);
}

const metaName = (name: string, content: string | null) =>
  upsert(`meta[name="${name}"]`, () => Object.assign(document.createElement("meta"), { name }), "content", content);

const metaProperty = (property: string, content: string | null) =>
  upsert(`meta[property="${property}"]`, () => {
    const el = document.createElement("meta");
    el.setAttribute("property", property);
    return el;
  }, "content", content);

const canonical = (href: string | null) =>
  upsert('link[rel="canonical"]', () => Object.assign(document.createElement("link"), { rel: "canonical" }), "href", href);

export default function Seo({ title, description, noindex = false, image = DEFAULT_OG_IMAGE, type = "website" }: SeoProps) {
  const { pathname } = useLocation();
  useEffect(() => {
    const url = noindex ? null : canonicalUrl(pathname);
    document.title = title;
    metaName("description", description);
    metaName("robots", noindex ? "noindex" : null);
    canonical(url);
    metaProperty("og:title", title);
    metaProperty("og:description", description);
    metaProperty("og:url", url);
    metaProperty("og:type", type);
    metaProperty("og:image", image);
    metaProperty("og:image:alt", title);
    metaName("twitter:title", title);
    metaName("twitter:description", description);
    metaName("twitter:image", image);
  }, [pathname, title, description, noindex, image, type]);
  return null;
}
