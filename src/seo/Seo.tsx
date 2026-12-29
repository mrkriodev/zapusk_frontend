import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import seo from "./pages.json";
import { getLang, type Lang } from "../i18n/i18n";

/** Мета-теги страницы: title, description, canonical, robots, Open Graph и Twitter.
 *  В браузере ставятся в рантайме; при сборке scripts/prerender.mjs снимает готовый DOM — и они попадают в статический HTML. */
export type SeoProps = {
  title: string;
  description: string;
  /** Закрыть страницу от индексации (приватные разделы, 404): robots=noindex, без canonical, og:url и hreflang.
   *  "follow" — robots="noindex, follow": сама страница не в выдаче, ссылки с неё обходятся (списки разделов справочника) */
  noindex?: boolean | "follow";
  /** Абсолютный адрес картинки превью (1200×630). По умолчанию — общий баннер og-image.png */
  image?: string;
  /** og:type, по умолчанию website */
  type?: string;
  /** Страница есть на ru/en/zh по адресам ?lang=: ссылки hreflang (ru — без параметра, он же x-default),
   *  canonical и og:url — на версию текущего языка. Список языков — hreflang только на них (статья справочника без
   *  перевода на zh — без hreflang zh); если текущего языка в списке нет, canonical — на русскую версию.
   *  Прочие параметры адреса (utm_*, неизвестный ?lang=) в canonical не попадают — он всегда на чистый адрес */
  alternates?: boolean | readonly Lang[];
};

const HREFLANGS = [["ru", ""], ["en", "?lang=en"], ["zh", "?lang=zh"], ["x-default", ""]] as const;

const ALL_LANGS: readonly Lang[] = ["ru", "en", "zh"];

/** link rel=alternate hreflang: снимаем прежние и ставим заново (или только снимаем, если base = null) */
function alternateLinks(base: string | null, langs: readonly Lang[]) {
  document.head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((el) => el.remove());
  if (base === null) return;
  for (const [lang, query] of HREFLANGS) {
    if (lang !== "x-default" && !langs.includes(lang)) continue;
    const el = Object.assign(document.createElement("link"), { rel: "alternate", href: base + query });
    el.setAttribute("hreflang", lang);
    document.head.appendChild(el);
  }
}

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

export default function Seo({ title, description, noindex = false, image = DEFAULT_OG_IMAGE, type = "website", alternates = false }: SeoProps) {
  const { pathname } = useLocation();
  // Строка, а не массив: новый массив на каждом рендере не должен перезапускать эффект
  const langsKey = (alternates === true ? ALL_LANGS : alternates || []).join();
  useEffect(() => {
    const lang = getLang();
    const langs = langsKey ? (langsKey.split(",") as Lang[]) : [];
    const self = canonicalUrl(pathname) + (langs.includes(lang) && lang !== "ru" ? `?lang=${lang}` : "");
    const url = noindex ? null : self;
    // hreflang — только у индексируемой страницы: ссылки на закрытые версии поисковик всё равно отбросит
    alternateLinks(langsKey && !noindex ? canonicalUrl(pathname) : null, langs);
    document.title = title;
    metaName("description", description);
    metaName("robots", noindex === "follow" ? "noindex, follow" : noindex ? "noindex" : null);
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
  }, [pathname, title, description, noindex, image, type, langsKey]);
  return null;
}
