import { lazyRoute } from "./lazyRoute";

// Ленивые страницы, которые есть в пререндере: их чанк main.tsx загружает до первого рендера (preloadRoute)
// «Инструкция»: статьи из src/help/content/*.md
export const HelpIndex = lazyRoute(() => import("../pages/Help/HelpIndex"));
export const HelpArticle = lazyRoute(() => import("../pages/Help/HelpArticle"));
// Инженерный справочник: главная, раздел и страница — один ленивый чанк (материалы, KaTeX, калькуляторы)
export const SpravochnikIndex = lazyRoute(() => import("../pages/Spravochnik/SpravochnikIndex"));
export const SpravochnikPage = lazyRoute(() => import("../pages/Spravochnik/SpravochnikPage"));

/** Чанк страницы по адресу — для предзагрузки до первого рендера (main.tsx): пререндер не сменяется пустым кадром */
export function preloadRoute(pathname: string): Promise<unknown> {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/spravochnik") return SpravochnikIndex.preload();
  if (path.startsWith("/spravochnik/")) return SpravochnikPage.preload();
  if (path === "/help") return HelpIndex.preload();
  if (path.startsWith("/help/")) return HelpArticle.preload();
  return Promise.resolve();
}
