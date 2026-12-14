import { isPrivateLinkPath } from "../analytics/metrika";

/** P5: /p/{token} — токен в адресе. До первого рендера и запросов API: meta referrer=no-referrer и robots=noindex.
 *  dist/p.html (scripts/prerender.mjs) уже содержит их в HTML; здесь — если сервер отдал общую оболочку spa.html
 *  (прод-nginx без правила для /p/). Дублирует заголовки Referrer-Policy и X-Robots-Tag. */
export function installPrivateLinkMeta(pathname: string = location.pathname) {
  if (!isPrivateLinkPath(pathname)) return;
  const meta = (name: string, content: string) => {
    let el = document.head.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
    if (!el) {
      el = document.createElement("meta");
      el.name = name;
      document.head.prepend(el);
    }
    el.content = content;
  };
  meta("referrer", "no-referrer");
  meta("robots", "noindex, nofollow");
}
