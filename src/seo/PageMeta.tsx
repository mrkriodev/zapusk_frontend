import { brandName, getLang, t } from "../i18n/i18n";
import { isAccountPath } from "../components/navConfig";
import Seo from "./Seo";
import seo from "./pages.json";
import { useLocation } from "react-router-dom";
import { SHOW_OPEN_SOURCE, PROJECTS } from "../config/features";

/** Мета-теги по маршруту (S15, SEO этап 1). Тексты публичных страниц — src/seo/pages.json.
 *  Страницы с данными (карточка Моделплейса) дополнительно ставят свой <Seo> с конкретным заголовком. */
type Meta = { name: string; title: string; description: string; noindex?: boolean };

const BRAND = seo.brand;
const HOME = seo.pages[0];
// Разделы, скрытые флагом (src/config/features.json): страница открывается по прямой ссылке, но не индексируется
const HIDDEN_FLAGS: Record<string, boolean> = { OPEN_SOURCE: !SHOW_OPEN_SOURCE };

function metaFor(pathname: string): Meta {
  const path = pathname.replace(/\/+$/, "") || "/";
  const page = seo.pages.find((p) => p.path === path);
  if (page) return "flag" in page && page.flag && HIDDEN_FLAGS[page.flag] ? { ...page, noindex: true } : page;
  if (path.startsWith("/modelplace/")) return { name: "Моделплейс", title: `Модель — Моделплейс | ${BRAND}`, description: "Карточка инженерной 3D-модели на Моделплейсе ЗАПУСК: характеристики, лицензия и 3D-просмотр." };
  // Статья ставит свой <Seo> (src/pages/Help/HelpArticle.tsx); без статьи адрес не индексируется
  if (path.startsWith("/help/")) return { name: "Инструкция", title: `Инструкция | ${BRAND}`, description: HOME.description, noindex: true };
  // Справочник: точные title, description и robots ставит сама страница (<Seo>); до её загрузки — noindex
  if (path === "/spravochnik" || path.startsWith("/spravochnik/")) return { name: "Справочник", title: `Инженерный справочник | ${BRAND}`, description: "Инженерный справочник ЗАПУСК: расчёты, свойства материалов, формулы и марки сталей.", noindex: true };
  if (path.startsWith("/factory/vendor")) return { name: "Фабрика", title: `Кабинет фабриканта | ${BRAND}`, description: HOME.description, noindex: true };
  // P5: проект по внешней ссылке — только просмотр, в поиск не попадает (заголовок ставит сама страница)
  if (path.startsWith("/p/")) return { name: "Проект по ссылке", title: `Проект по ссылке | ${BRAND}`, description: HOME.description, noindex: true };
  // P2: раздел «Проекты» (личный, в поиск не попадает); карточка проекта может уточнить заголовок своим <Seo>
  if (PROJECTS && (path === "/projects" || path.startsWith("/projects/"))) return { name: "Проекты", title: `Проекты | ${BRAND}`, description: HOME.description, noindex: true };
  if (path.startsWith("/billing/")) return { name: "Оплата", title: `Оплата | ${BRAND}`, description: HOME.description, noindex: true };
  if (isAccountPath(path)) return { name: "Личный кабинет", title: `Личный кабинет | ${BRAND}`, description: HOME.description, noindex: true };
  return { name: "Страница не найдена", title: `Страница не найдена | ${BRAND}`, description: HOME.description, noindex: true };
}

/** Заголовок вкладки: русские SEO-тексты для поиска; на en/zh — переведённое короткое название, как раньше */
function localizedMeta(meta: Meta): Meta {
  if (getLang() === "ru") return meta;
  const brand = brandName();
  const title = meta === HOME || meta.name === HOME.name ? `${brand} — ${t(meta.name)}` : `${t(meta.name)} — ${brand}`;
  return { ...meta, title, description: t(meta.description) };
}

/** Монтируется внутри BrowserRouter, один раз на приложение. */
export default function PageMeta() {
  const { pathname } = useLocation();
  const meta = localizedMeta(metaFor(pathname));
  // Главная «/» — на ru/en/zh (?lang=en|zh, пререндер index.en.html и index.zh.html): hreflang и canonical на свой язык,
  // как у справочника. Остальные разделы — без hreflang
  const home = (pathname.replace(/\/+$/, "") || "/") === "/";
  return <Seo title={meta.title} description={meta.description} noindex={meta.noindex} alternates={home} />;
}
