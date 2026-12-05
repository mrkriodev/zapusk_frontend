import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { brandName, t } from "../i18n/i18n";
import { LEGAL_DOCS } from "../constants/legal";
import { isAccountPath } from "../components/navConfig";

/** Заголовок и описание страницы (S15). Русские строки — ключи t(). */
type Meta = { title?: string; description: string; noindex?: boolean };

const HOME_DESCRIPTION = "ИИ-инженер для дизайна аэрокосмических деталей: от запроса в чате до CAD-модели, расчёта и производства.";

function metaFor(pathname: string): Meta {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/") return { description: HOME_DESCRIPTION };
  if (path === "/modelplace") return { title: "Моделплейс", description: "Каталог готовых инженерных 3D-моделей: камеры сгорания, сопла, теплообменники и другие детали с характеристиками и лицензией." };
  if (path.startsWith("/modelplace/")) return { title: "Моделплейс", description: "Карточка инженерной 3D-модели: характеристики, лицензия и 3D-просмотр." };
  if (path === "/factory") return { title: "Фабрика", description: "Изготовление деталей на производствах-партнёрах и подключение фабрикантов к платформе." };
  if (path.startsWith("/factory/")) return { title: "Фабрика", description: "Кабинет фабриканта: заявка на подключение производства к платформе.", noindex: true };
  if (path === "/knowledge") return { title: "Ядро знаний", description: "Ядро инженерных знаний платформы: источники, коллекции и рост базы." };
  if (path === "/legal") return { title: "Документы", description: "Юридические документы платформы: соглашение, лицензионные условия, политики и согласие." };
  if (path === "/open-source") return { title: "Открытое ПО", description: "Компоненты с открытым исходным кодом и их лицензии." };
  const legal = LEGAL_DOCS.find((d) => path === `/legal/${d.slug}`);
  if (legal) return { title: legal.title, description: legal.description };
  if (isAccountPath(path)) return { title: "Личный кабинет", description: HOME_DESCRIPTION, noindex: true };
  return { title: "Страница не найдена", description: HOME_DESCRIPTION, noindex: true };
}

function setMeta(name: string, content: string | null) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (content === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("meta");
    el.name = name;
    document.head.appendChild(el);
  }
  el.content = content;
}

function setCanonical(href: string | null) {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (href === null) {
    el?.remove();
    return;
  }
  if (!el) {
    el = document.createElement("link");
    el.rel = "canonical";
    document.head.appendChild(el);
  }
  el.href = href;
}

const SITE_ORIGIN = "https://zapusk.io";

/** Ставит document.title, meta description, robots и canonical по текущему маршруту. Монтируется внутри BrowserRouter. */
export default function PageMeta() {
  const { pathname } = useLocation();
  useEffect(() => {
    const meta = metaFor(pathname);
    const brand = brandName();
    document.title = meta.title ? `${t(meta.title)} — ${brand}` : `${brand} — ${t("Дизайн аэрокосмических деталей")}`;
    setMeta("description", t(meta.description));
    setMeta("robots", meta.noindex ? "noindex" : null);
    setCanonical(meta.noindex ? null : SITE_ORIGIN + (pathname.replace(/\/+$/, "") || "/"));
  }, [pathname]);
  return null;
}
